(() => {
  const cfg=window.BB_CONFIG||{};
  const ready=cfg.SUPABASE_URL?.startsWith('https://')&&cfg.SUPABASE_ANON_KEY;
  const $=s=>document.querySelector(s);
  const login=$('#login'),panel=$('#panel'),status=$('#status'),panelStatus=$('#panel-status');
  let db,members=[],memberships=[],uses=[],payments=[],visits=[],selectedMember=null,selectedMembership=null,currentVisitId=null;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(Number(v));
  const date=v=>new Date(v).toLocaleDateString('es-MX',{day:'2-digit',month:'short',year:'numeric'});
  const active=m=>m&&m.status==='active'&&new Date(m.ends_at)>new Date()&&new Date(m.starts_at)<=new Date();
  const message=(el,t,type='')=>{el.textContent=t;el.className='message '+type;};
  const planName=id=>({basic:'Básico',plus:'Plus',premium:'Premium'}[id]||id);
  function memberMembership(member){return memberships.filter(m=>m.member_id===member.id).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0]||null;}
  async function load(){
    message(panelStatus,'Cargando socios…');
    const [mr,ar,ur,pr,vr]=await Promise.all([
      db.from('club_members').select('*').order('created_at',{ascending:false}),
      db.from('club_memberships').select('*,club_plans(name,price)').order('created_at',{ascending:false}),
      db.from('club_benefit_uses').select('membership_id,benefit_type,visit_id,courtesy_item,guest_name,used_at').order('used_at',{ascending:false}),
      db.from('club_payments').select('*,club_memberships(member_id,plan_id)').order('paid_at',{ascending:false}),
      db.from('club_visits').select('id,membership_id,visited_at').order('visited_at',{ascending:false})
    ]);
    const err=mr.error||ar.error||ur.error||pr.error||vr.error;
    if(err){message(panelStatus,'No se pudieron cargar los datos del Club. Ejecuta primero la migración SQL. Detalle: '+err.message,'error');return;}
    members=mr.data||[];memberships=ar.data||[];uses=ur.data||[];payments=pr.data||[];visits=vr.data||[];
    $('#member-count').textContent=members.length+' socio(s)';
    renderMembers();
    message(panelStatus,'Datos del Club actualizados.','success');
    if(selectedMember){selectedMember=members.find(x=>x.id===selectedMember.id)||null;selectedMembership=selectedMember?memberMembership(selectedMember):null;currentVisitId=selectedMembership?(visits.find(v=>v.membership_id===selectedMembership.id&&new Date(v.visited_at).toDateString()===new Date().toDateString())?.id||null):null;renderDetail();}
  }
  function renderMembers(){
    const q=$('#search').value.trim().toLowerCase();
    const filtered=members.filter(m=>(m.full_name+' '+m.phone+' '+m.member_number).toLowerCase().includes(q));
    $('#members').innerHTML=filtered.length?filtered.map(m=>{
      const sub=memberMembership(m),isActive=active(sub);
      return '<article class="club-member"><div class="club-member-head"><div><h4>'+esc(m.full_name)+'</h4><div class="club-meta">'+esc(m.member_number)+' · '+esc(m.phone)+'</div></div><span class="club-pill '+(isActive?'active':'expired')+'">'+(isActive?'Activo':'Sin vigencia')+'</span></div><div class="club-meta">'+(sub?esc(planName(sub.plan_id))+' · vence '+date(sub.ends_at):'Sin membresías registradas')+'<br>INE: '+(m.ine_verified?'Verificada':'Pendiente de verificación')+'</div><div class="club-actions"><button class="primary" type="button" data-open="'+esc(m.id)+'">Abrir ficha</button><button type="button" data-renew="'+esc(m.id)+'">Renovar / cambiar plan</button></div></article>';
    }).join(''):'<div class="club-empty">No se encontraron socios.</div>';
    $('#members').querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>selectMember(b.dataset.open)));
    $('#members').querySelectorAll('[data-renew]').forEach(b=>b.addEventListener('click',()=>{const m=members.find(x=>x.id===b.dataset.renew);if(!m)return;$('#member-number').value=m.phone.replace(/\D/g,'');$('#full-name').value=m.full_name;$('#phone').value=m.phone;$('#ine-verified').checked=m.ine_verified;$('#member-form').scrollIntoView({behavior:'smooth',block:'center'});}));
  }
  function selectMember(id){selectedMember=members.find(m=>m.id===id)||null;selectedMembership=selectedMember?memberMembership(selectedMember):null;currentVisitId=selectedMembership?(visits.find(v=>v.membership_id===selectedMembership.id&&new Date(v.visited_at).toDateString()===new Date().toDateString())?.id||null):null;renderDetail();if(selectedMember)requestAnimationFrame(()=>$('#member-detail').scrollIntoView({behavior:'smooth',block:'start'}));}
  function limits(plan,type){
    const all=uses.filter(u=>u.membership_id===selectedMembership.id&&u.benefit_type===type);
    const inVisit=uses.filter(u=>u.visit_id===currentVisitId&&u.benefit_type===type);
    if(type==='member_haircut')return {used:all.length,total:2,blocked:inVisit.length>=1,scope:'en el periodo'};
    if(type==='guest_haircut'){
      if(plan==='premium')return {used:inVisit.length,total:1,blocked:inVisit.length>=1,scope:'en esta visita'};
      return {used:all.length,total:plan==='plus'?1:0,blocked:all.length>=1,scope:'en el periodo'};
    }
    if(type==='beard_ritual'||type==='facial_mask'){
      if(plan==='premium')return {used:inVisit.length,total:1,blocked:inVisit.length>=1,scope:'en esta visita'};
      return {used:all.length,total:plan==='plus'?1:0,blocked:all.length>=1,scope:'en el periodo'};
    }
    if(type==='courtesy')return {used:plan==='premium'?inVisit.length:all.length,total:plan==='premium'?3:2,blocked:(plan==='premium'?inVisit.length:all.length)>=(plan==='premium'?3:2),scope:plan==='premium'?'en esta visita':'en el periodo'};
    return {used:0,total:0,blocked:true,scope:'en el periodo'};
  }
  function renderDetail(){
    const el=$('#member-detail');
    if(!selectedMember){el.hidden=true;return;}
    el.hidden=false;
    const sub=selectedMembership,isActive=active(sub),plan=sub?.plan_id||'';
    const recentUses=sub?uses.filter(u=>u.membership_id===sub.id).slice(0,12):[];
    const benefits=[
      ['member_haircut','Corte del titular'],
      ['guest_haircut','Corte para invitado'],
      ['beard_ritual','Barba con ritual'],
      ['facial_mask','Mascarilla facial'],
      ['courtesy','Cortesía']
    ];
    el.innerHTML='<div class="club-detail-top"><button type="button" class="club-actions club-detail-close" id="close-member-detail" aria-label="Cerrar ficha">Cerrar ficha ×</button></div><div class="club-heading"><div><p class="eyebrow">FICHA DEL SOCIO</p><h3>'+esc(selectedMember.full_name)+'</h3><p class="club-meta">Teléfono: '+esc(selectedMember.phone)+' · Código privado: <strong>'+esc(selectedMember.public_lookup_code||"Pendiente")+'</strong></p></div><span class="club-pill '+(isActive?'active':'expired')+'">'+(isActive?'Membresía activa':'Membresía no vigente')+'</span></div>'+
      (sub?'<p class="club-meta">Plan '+esc(planName(plan))+' · '+money(sub.club_plans?.price||({basic:269,plus:549,premium:899}[plan]))+' · '+date(sub.starts_at)+' al '+date(sub.ends_at)+'</p>':'<p class="club-note">Este socio todavía no tiene una membresía.</p>')+
      (isActive?'<div class="club-actions"><button class="primary" id="start-visit" type="button" '+(currentVisitId?'disabled':'')+'>'+(currentVisitId?'Visita iniciada':'Registrar visita del titular')+'</button></div><p class="club-note">'+(currentVisitId?'Visita abierta. Registra los beneficios utilizados en esta visita.':'Primero registra la visita para habilitar el consumo de beneficios.')+'</p><div class="club-benefits">'+benefits.map(([type,label])=>{const l=limits(plan,type);return '<button type="button" data-benefit="'+type+'" '+(!currentVisitId||l.total===0||l.blocked||l.used>=l.total?'disabled':'')+'>'+esc(label)+'<br><small>'+l.used+' / '+l.total+' utilizados '+l.scope+'</small></button>';}).join('')+'</div>':'')+
      '<h4 style="margin-top:22px">Últimos beneficios registrados</h4>'+
      (recentUses.length?'<div class="club-meta">'+recentUses.map(u=>'<div>• '+date(u.used_at)+' — '+esc(({member_haircut:'Corte titular',guest_haircut:'Corte invitado',beard_ritual:'Barba con ritual',facial_mask:'Mascarilla',courtesy:'Cortesía'}[u.benefit_type]))+(u.guest_name?' ('+esc(u.guest_name)+')':'')+(u.courtesy_item?' ('+esc(u.courtesy_item)+')':'')+'</div>').join('')+'</div>':'<p class="club-note">Todavía no hay beneficios registrados.</p>')+
      '<h4 style="margin-top:22px">Historial de pagos</h4>'+(sub?payments.filter(p=>p.club_memberships?.member_id===selectedMember.id).map(p=>'<div class="club-meta">• '+date(p.paid_at)+' — '+money(p.amount)+' · '+esc(({cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',other:'Otro'}[p.payment_method]||p.payment_method))+' · '+esc(planName(p.club_memberships?.plan_id))+'</div>').join(''):'') ;
    const close=$('#close-member-detail');if(close)close.addEventListener('click',()=>{selectedMember=null;selectedMembership=null;currentVisitId=null;el.hidden=true;});
    const start=$('#start-visit');
    if(start)start.addEventListener('click',async()=>{start.disabled=true;const {data,error}=await db.rpc('club_start_visit',{p_membership_id:sub.id});if(error){message(panelStatus,error.message,'error');start.disabled=false;return;}currentVisitId=data;message(panelStatus,'Visita iniciada. Ya puedes registrar los beneficios.','success');renderDetail();});
    el.querySelectorAll('[data-benefit]').forEach(b=>b.addEventListener('click',async()=>{
      const type=b.dataset.benefit;let guest=null,courtesy=null;
      if(type==='guest_haircut'){guest=window.prompt('Nombre del invitado que recibirá el corte:');if(!guest?.trim())return;}
      if(type==='courtesy'){courtesy=window.prompt('Escribe la cortesía: Agua, Café, Refresco o Snack');if(!courtesy)return;const map={agua:'Agua',cafe:'Café',café:'Café',refresco:'Refresco',snack:'Snack'};courtesy=map[courtesy.trim().toLowerCase()];if(!courtesy){message(panelStatus,'Cortesía no válida.','error');return;}}
      b.disabled=true;
      const {error}=await db.rpc('club_redeem_benefit',{p_visit_id:currentVisitId,p_benefit_type:type,p_guest_name:guest,p_courtesy_item:courtesy});
      if(error){message(panelStatus,error.message,'error');b.disabled=false;return;}
      message(panelStatus,'Beneficio registrado correctamente.','success');await load();
    }));
  }
  if(!ready||!window.supabase){message(status,'No se pudo cargar la configuración de Supabase.','error');return;}
  db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
  async function openSession(){const {data}=await db.auth.getSession();const on=!!data?.session;login.hidden=on;panel.hidden=!on;$('#logout').hidden=!on;if(on)await load();}
  login.addEventListener('submit',async e=>{e.preventDefault();const b=login.querySelector('button');b.disabled=true;message(status,'Iniciando sesión…');const {error}=await db.auth.signInWithPassword({email:$('#email').value,password:$('#password').value});b.disabled=false;if(error)message(status,'No pudimos iniciar sesión. Revisa tus datos.','error');else await openSession();});
  $('#logout').addEventListener('click',async()=>{await db.auth.signOut();login.hidden=false;panel.hidden=true;$('#logout').hidden=true;selectedMember=null;});
  function whatsappDigits(phone){
    let digits=String(phone||'').replace(/\D/g,'');
    if(digits.length===10)digits='52'+digits;
    return digits;
  }
  function welcomeWhatsAppUrl(member,sub){
    const plan=planName(sub.plan_id);
    const text='¡Felicidades, '+member.full_name+'!\n\n¡Hoy tomaste una excelente decisión al convertirte en miembro del Club Barber & Beauty! Nos alegra tenerte con nosotros. A partir de hoy podrás disfrutar de los beneficios de tu membresía '+plan+', diseñada para que disfrutes de una experiencia de cuidado personal y atención especial.\n\nTus datos de socio:\n• Código privado de consulta: '+String(member.public_lookup_code||'')+'\nGuarda este código; lo necesitarás junto con tu celular para consultar tu membresía.\n• Membresía: '+plan+'\n• Vigencia: '+date(sub.starts_at)+' al '+date(sub.ends_at)+'\n\nGracias por confiar en nosotros. ¡Será un gusto atenderte!\n\nClub Barber & Beauty';
    const phone=whatsappDigits(member.phone);
    return phone?'https://api.whatsapp.com/send?'+new URLSearchParams({phone,text}).toString():'';
  }
  $('#member-form').addEventListener('submit',async e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const b=form.querySelector('button[type="submit"]');
    b.disabled=true;message(panelStatus,'Registrando pago y membresía…');
    const {data,error}=await db.rpc('club_register_membership',{p_member_number:$('#phone').value.replace(/\D/g,''),p_full_name:$('#full-name').value.trim(),p_phone:$('#phone').value.trim(),p_ine_verified:$('#ine-verified').checked,p_plan_id:$('#plan-id').value,p_payment_method:$('#payment-method').value});
    b.disabled=false;
    if(error){message(panelStatus,error.message,'error');return;}
    message(panelStatus,'Membresía registrada. Abriendo WhatsApp…','success');
    form.reset();$('#member-number').value='';
    const {data:sub,error:subError}=await db.from('club_memberships').select('*,club_plans(name,price)').eq('id',data).single();
    if(subError||!sub){message(panelStatus,'La membresía se registró, pero no se pudo recuperar para preparar la bienvenida.','error');return;}
    let member=members.find(m=>m.id===sub.member_id);
    if(!member){
      const {data:found}=await db.from('club_members').select('*').eq('id',sub.member_id).single();
      member=found||null;
    }
    if(!member){message(panelStatus,'La membresía se registró, pero no se encontró el teléfono del socio.','error');return;}
    selectMember(sub.member_id);
    const url=welcomeWhatsAppUrl(member,sub);
    if(!url){message(panelStatus,'La membresía se registró, pero el teléfono no es válido para abrir WhatsApp.','error');return;}
    window.location.href=url;
  });
  $('#search').addEventListener('input',renderMembers);
  db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){login.hidden=false;panel.hidden=true;$('#logout').hidden=true;selectedMember=null;}});
  openSession();
})();