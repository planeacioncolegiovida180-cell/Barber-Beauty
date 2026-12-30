
(() => {
  const cfg = window.BB_CONFIG || {};
  const ready = cfg.SUPABASE_URL?.startsWith('https://') && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('PEGA_AQUI');
  const grid = document.querySelector('#service-grid');
  const serviceSelect = document.querySelector('#service');
  const dateInput = document.querySelector('#date');
  const timeSelect = document.querySelector('#time');
  const form = document.querySelector('#booking-form');
  const message = document.querySelector('#form-message');
  const bookingCodeBox = document.querySelector('#booking-code-box');
  const bookingCodeValue = document.querySelector('#booking-code-value');
  const copyBookingCode = document.querySelector('#copy-booking-code');
  let db, services = [], busy = [], slotAssignments = {};
  const today = new Date();
  dateInput.min = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  const say = (txt, kind='') => { message.textContent = txt; message.className = `message ${kind}`; };
  const mins = t => { const [h,m] = t.split(':').map(Number); return h*60+m; };
  const fmt = n => `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
  const money = value => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(Number(value));
  const displayTime = value => new Date('2000-01-01T' + String(value).slice(0,5) + ':00').toLocaleTimeString('es-MX',{hour:'numeric',minute:'2-digit'});


  function updateBookingHelp() {
    const help = document.querySelector('#provider-help');
    if (help) help.textContent = 'Barber & Beauty asignará automáticamente al profesional disponible.';
  }

  function renderBookingServiceSummary() {
    const summary = document.querySelector('#booking-service-summary');
    if (!summary) return;
    const selected = services.find(service => service.id === serviceSelect.value);
    if (!selected) {
      summary.hidden = true;
      summary.innerHTML = '';
      return;
    }
    summary.hidden = false;
    summary.innerHTML = `<div class="booking-summary-heading"><span>RESUMEN DEL SERVICIO</span><strong>${money(selected.price)}</strong></div>
      <h4>${esc(selected.name)}</h4>
      <p>${esc(selected.description || 'Servicio personalizado.')}</p>
      <div class="booking-summary-meta"><span><b>${Number(selected.duration_minutes)} min</b> de atención aproximada</span><span>Precio en MXN</span></div>`;
  }

  // Fotografías ilustrativas gratuitas de Unsplash; se enlaza la autoría en cada tarjeta.
  const servicePhotos = {
    fade: {
      src:'https://images.unsplash.com/photo-1792636893217-4a317c0e4661?auto=format&fit=crop&w=1000&q=82',
      alt:'Corte masculino con textura y degradado',
      credit:'Langanis Studio',
      page:'https://unsplash.com/photos/textured-fade-haircut-on-person-nahzpyAy-hw'
    },
    barbering: {
      src:'https://images.unsplash.com/photo-1703792686383-4f307cbfa544?auto=format&fit=crop&w=1000&q=82',
      alt:'Cliente recibiendo un corte en barbería',
      credit:'Kawê Rodrigues',
      page:'https://unsplash.com/photos/a-man-getting-his-hair-cut-at-a-barber-shop-2hCDn1YxbEM'
    },
    styling: {
      src:'https://images.unsplash.com/photo-1605497788044-5a32c7078486?auto=format&fit=crop&w=1000&q=82',
      alt:'Barbero trabajando el peinado de un cliente',
      credit:'delfina pan',
      page:'https://unsplash.com/photos/barber-blow-drying-hair-in-salon-wJoB8D3hnzc'
    },
    nails: {
      src:'https://images.unsplash.com/photo-1672405313394-93dff75eae32?auto=format&fit=crop&w=1000&q=82',
      alt:'Manicure con esmalte azul y blanco',
      credit:'Konstantin Shmatov',
      page:'https://unsplash.com/photos/a-womans-hand-with-a-blue-and-white-manicure-k7W22Jh0GfY'
    },
    manicure: {
      src:'https://images.unsplash.com/photo-1792679430537-e839a310e071?auto=format&fit=crop&w=1000&q=82',
      alt:'Aplicación profesional de esmalte en uñas',
      credit:'Stefan Vibes',
      page:'https://unsplash.com/photos/manicurist-applying-gel-polish-Fr_hnLyqWrk'
    }
  };

  function photoForService(service) {
    const name = String(service.name || '').toLocaleLowerCase('es-MX');

    // Coincidencias específicas para que cada servicio muestre una imagen pertinente.
    if (/mascarilla facial|mascarilla|facial/.test(name)) return {
      src:'https://images.unsplash.com/photo-1782159981479-0fafb56d3cd6?auto=format&fit=crop&w=1000&q=82',
      alt:'Profesional aplicando una mascarilla facial durante un tratamiento de belleza',
      credit:'Ernesto Samaniego',
      page:'https://unsplash.com/photos/beauty-professional-applies-a-soothing-facial-mask-NEHSvwdNPvQ'
    };

    if (/arreglo y perfilado de barba|arreglo.*barba/.test(name)) return {
      src:'https://images.unsplash.com/photo-1743779035881-9205ef92f1ce?auto=format&fit=crop&w=1000&q=82',
      alt:'Barbero arreglando la barba de un cliente con máquina',
      credit:'Amanda Vick',
      page:'https://unsplash.com/photos/someone-is-getting-their-beard-trimmed-with-clippers-rhjvSdEYlqg'
    };

    if (/perfilado de barba|perfilado.*barba|barba.*perfil/.test(name)) return {
      src:'https://images.unsplash.com/photo-1599011176306-4a96f1516d4d?auto=format&fit=crop&w=1000&q=82',
      alt:'Barbero perfilando cuidadosamente la barba de un cliente',
      credit:'Mr Shave',
      page:'https://unsplash.com/photos/barber-trimming-beard-in-salon-4k60yfGy7fU'
    };

    if (/retiro de material|retiro.*material|retirar.*material/.test(name)) return {
      src:'https://images.unsplash.com/photo-1792679430758-effd7e1366ad?auto=format&fit=crop&w=1000&q=82',
      alt:'Técnica de uñas retirando material con torno eléctrico',
      credit:'Stefan Vibes',
      page:'https://unsplash.com/photos/person-using-electric-nail-file-GQ1c6p35Rec'
    };

    if (/soft\s*gel|gel suave|extensi[oó]n.*gel/.test(name)) return {
      src:'https://images.unsplash.com/photo-1792679430263-b6e4df8b8963?auto=format&fit=crop&w=1000&q=82',
      alt:'Aplicación profesional de gel sobre una uña para un servicio de uñas',
      credit:'Stefan Vibes',
      page:'https://unsplash.com/photos/manicurist-applying-gel-to-fingernail-Fjde5o91dBA'
    };

    if (service.category === 'nails') {
      return /gel|acrí|acril|aplic|manicur|esmalt|retiro|pedicur/.test(name)
        ? servicePhotos.manicure : servicePhotos.nails;
    }
    if (/fade|degrad|desvanec|taper/.test(name)) return servicePhotos.fade;
    if (/peinad|estil|barba|diseñ|disen/.test(name)) return servicePhotos.styling;
    return servicePhotos.barbering;
  }

  function renderServices(filter='all') {
    grid.hidden = false;
    const shown = services.filter(s => filter==='all' || s.category===filter);
    grid.innerHTML = shown.map(s => {
      const photo = photoForService(s);
      return `<article class="service-card">
        <div class="service-photo-wrap">
          <img class="service-photo" src="${photo.src}" alt="${esc(photo.alt)}" loading="lazy" decoding="async">
          <a class="photo-credit" href="${photo.page}" target="_blank" rel="noopener noreferrer">Foto: ${esc(photo.credit)} / Unsplash</a>
        </div>
        <div class="service-top"><span class="service-category">${s.category==='barber'?'BARBER':'BEAUTY'}</span><span class="service-price">${money(s.price)}</span></div>
        <h3>${esc(s.name)}</h3><p>${esc(s.description||'Servicio personalizado.')}</p>
        <div class="service-meta"><span>${Number(s.duration_minutes)} min aprox.</span><span>Atención profesional</span></div>
        <button class="service-book-button" type="button" data-book-service="${esc(s.id)}">Elegir este servicio <span aria-hidden="true">→</span></button>
      </article>`;
    }).join('') || '<p class="muted">No hay servicios en esta categoría.</p>';
    document.querySelectorAll('.filter').forEach(button => {
      const selected = button.dataset.filter === filter;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    const status = document.querySelector('#filter-status');
    if (status) {
      const categoryName = filter === 'all' ? 'Todos los servicios' : filter === 'barber' ? 'Barber' : 'Beauty';
      status.textContent = categoryName + ': ' + shown.length + (shown.length === 1 ? ' servicio disponible.' : ' servicios disponibles.');
    }
  }

  function esc(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

  async function load() {
    if (!ready || !window.supabase) {
      grid.innerHTML='<p class="muted">El catálogo está listo. Para activar las reservaciones, primero conecta tu proyecto gratuito de Supabase siguiendo el archivo LEEME.</p>';
      say('Falta conectar la base de datos. Sigue los pasos de LEEME.txt para activar las citas.','error');
      form.querySelector('button[type=submit]').disabled=true;
      return;
    }

    db = window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
    const {data,error}=await db.from('services').select('id,name,description,price,duration_minutes,category,provider_services(provider_id,providers(id,name))').eq('active',true).order('category').order('name');

    if(error){
      grid.innerHTML='<p class="muted">No pudimos cargar los servicios. Revisa la configuración de Supabase.</p>';
      say('No se pudo conectar con la agenda. Revisa el archivo LEEME.','error');
      return;
    }

    services=data.map(s=>({...s,eligible_providers:(s.provider_services||[]).filter(ps=>ps.providers).map(ps=>ps.providers)}));
    grid.hidden = true;
    grid.innerHTML = '<p class="muted">Selecciona Todos, Barber o Beauty para consultar los servicios.</p>';
    serviceSelect.innerHTML='<option value="">Selecciona un servicio</option>'+services.map(s=>`<option value="${s.id}">${esc(s.name)} — ${money(s.price)} MXN</option>`).join('');
    updateBookingHelp();
  }

  document.querySelectorAll('.filter').forEach(b=>b.addEventListener('click',()=>{
    renderServices(b.dataset.filter);
  }));


  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-book-service]');
    if (!button) return;
    const selected = services.find(s => s.id === button.dataset.bookService);
    if (!selected) return;
    serviceSelect.value = selected.id;
    updateBookingHelp();
    loadTimes();
    document.querySelector('#reservar').scrollIntoView({behavior:'smooth',block:'start'});
    say('Servicio seleccionado: ' + selected.name + '. Completa la fecha y el horario para continuar.');
  });

  async function loadTimes(){
    timeSelect.disabled=true;
    timeSelect.innerHTML='<option value="">Consultando horarios…</option>';
    slotAssignments = {};
    const sid=serviceSelect.value,date=dateInput.value;

    if(!sid||!date){
      timeSelect.innerHTML='<option value="">Elige servicio y fecha</option>';
      return;
    }

    const chosen=services.find(s=>s.id===sid);
    if(!chosen){
      timeSelect.innerHTML='<option value="">Servicio no disponible</option>';
      return;
    }

    const [y,m,d]=date.split('-').map(Number);
    const weekday=new Date(y,m-1,d).getDay();
    if(weekday===0){
      timeSelect.innerHTML='<option value="">No abrimos los domingos</option>';
      return;
    }

    const {data:loads,error:loadError}=await db.rpc('get_provider_daily_load',{p_service_id:sid,p_date:date});
    if(loadError){
      timeSelect.innerHTML='<option value="">No se pudo consultar</option>';
      say('No pudimos consultar la disponibilidad. Intenta de nuevo.','error');
      return;
    }
    const candidates=(loads||[]).map(p=>({...p,appointment_count:Number(p.appointment_count||0)}));
    if(!candidates.length){
      timeSelect.innerHTML='<option value="">No hay profesionales disponibles para este servicio</option>';
      return;
    }

    const busyResults=await Promise.all(candidates.map(async p=>{
      const {data,error}=await db.rpc('get_busy_slots',{p_provider_id:p.provider_id,p_date:date});
      return {provider:p,busy:error?null:(data||[])};
    }));
    if(busyResults.some(item=>item.busy===null)){
      timeSelect.innerHTML='<option value="">No se pudo consultar</option>';
      say('No pudimos consultar los horarios. Intenta de nuevo.','error');
      return;
    }

    const duration=Number(chosen.duration_minutes),options=[];
    const now=new Date();
    const isToday=date===`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    const currentMinute=now.getHours()*60+now.getMinutes();

    for(let start=16*60;start+duration<=20*60;start+=30){
      if(isToday&&start<=currentMinute)continue;
      const end=start+duration;
      const available=busyResults
        .filter(item=>start>=mins(String(item.provider.work_start).slice(0,5))&&end<=mins(String(item.provider.work_end).slice(0,5)))
        .filter(item=>!item.busy.some(b=>start<mins(String(b.end_time).slice(0,5))&&end>mins(String(b.start_time).slice(0,5))))
        .sort((a,b)=>a.provider.appointment_count-b.provider.appointment_count||String(a.provider.provider_name).localeCompare(String(b.provider.provider_name),'es'));
      if(available.length){
        const chosenProvider=available[0].provider;
        const time=fmt(start);
        slotAssignments[time]=chosenProvider.provider_id;
        options.push(time);
      }
    }

    timeSelect.innerHTML='<option value="">Selecciona horario</option>'+options.map(t=>`<option value="${t}">${displayTime(t)}</option>`).join('');
    if(!options.length)timeSelect.innerHTML='<option value="">No hay horarios disponibles</option>';
    timeSelect.disabled=!options.length;
  }

  const clubCheck=document.querySelector('#is-club-member');
  const clubPhoneWrap=document.querySelector('#club-member-phone-wrap');
  const clubPhoneInput=document.querySelector('#club-member-phone');
  if(clubCheck&&clubPhoneWrap){clubCheck.addEventListener('change',()=>{clubPhoneWrap.hidden=!clubCheck.checked;if(clubPhoneInput){clubPhoneInput.required=clubCheck.checked;clubPhoneInput.disabled=!clubCheck.checked;if(!clubCheck.checked)clubPhoneInput.value='';}});if(clubPhoneInput)clubPhoneInput.disabled=!clubCheck.checked;}


  const membershipLookupForm=document.querySelector('#membership-lookup-form');
  const membershipLookupPhone=document.querySelector('#membership-lookup-phone');
  const membershipLookupCode=document.querySelector('#membership-lookup-code');
  const membershipLookupResult=document.querySelector('#membership-lookup-result');
  if(membershipLookupForm){
    membershipLookupForm.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!db){membershipLookupResult.textContent='El servicio no está disponible en este momento.';membershipLookupResult.className='membership-lookup-result is-error';return;}
      const digits=membershipLookupPhone.value.replace(/\D/g,'').slice(-10);
      const lookupCode=membershipLookupCode.value.trim().toUpperCase();
      if(!/^[A-F0-9]{8}$/.test(lookupCode)){
        membershipLookupResult.textContent='Escribe tu código privado de 8 caracteres.';
        membershipLookupResult.className='membership-lookup-result error is-error';return;
      }
      if(digits.length!==10){
        membershipLookupResult.textContent='Escribe los 10 dígitos del celular registrado.';
        membershipLookupResult.className='membership-lookup-result error';return;
      }
      const button=membershipLookupForm.querySelector('button[type="submit"]');
      button.disabled=true;
      membershipLookupResult.textContent='Consultando tu membresía…';
      membershipLookupResult.className='membership-lookup-result is-loading';
      try{
        const {data,error}=await db.rpc('club_public_membership_status_v2',{
          p_lookup_code:lookupCode,p_phone:digits
        });
        if(error) throw error;
        const record=Array.isArray(data)?data[0]:data;
        if(!record||!record.found){
          membershipLookupResult.textContent='No pudimos validar los datos. Verifica tu código privado y celular.';
          membershipLookupResult.className='membership-lookup-result error';return;
        }
        if(!record.ends_at){
          membershipLookupResult.textContent='Encontramos tu registro, pero todavía no tiene una membresía registrada.';
          membershipLookupResult.className='membership-lookup-result is-info';return;
        }
        const end=new Date(record.ends_at).toLocaleDateString('es-MX',{day:'2-digit',month:'long',year:'numeric'});
        const start=record.starts_at?new Date(record.starts_at).toLocaleDateString('es-MX',{day:'2-digit',month:'long',year:'numeric'}):'';
        membershipLookupResult.innerHTML='<div class="membership-result-card"><div class="membership-result-heading"><span class="membership-result-label">ESTATUS DE TU MEMBRESÍA</span><strong class="membership-result-status '+(record.is_active?'active':'inactive')+'"><span aria-hidden="true">'+(record.is_active?'✓':'!')+'</span>'+(record.is_active?'Vigente':'No vigente')+'</strong></div><div class="membership-result-details"><div class="membership-result-detail"><span>Plan contratado</span><strong>'+esc(record.plan_name||'No disponible')+'</strong></div><div class="membership-result-detail"><span>Periodo de vigencia</span><strong>'+(start||'—')+' al '+end+'</strong></div></div></div>';
        membershipLookupResult.className='membership-lookup-result is-success';
      }catch(error){
        console.error('Error al consultar membresía:',error);
        membershipLookupResult.textContent='No fue posible consultar el estatus. Inténtalo más tarde.';
        membershipLookupResult.className='membership-lookup-result error is-error';
      }finally{
        button.disabled=false;
      }
    });
  }

  serviceSelect.addEventListener('change',()=>{renderBookingServiceSummary();loadTimes();});
  dateInput.addEventListener('change',loadTimes);

  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!db)return;
    if (bookingCodeBox) bookingCodeBox.hidden = true;

    const service_id=serviceSelect.value,date=dateInput.value,start_time=timeSelect.value,provider_id=slotAssignments[start_time];
    const customer_name=document.querySelector('#customer-name').value.trim();
    const phone=document.querySelector('#phone').value.trim();
    const notesBase=document.querySelector('#notes').value.trim();
    const isClubMember=document.querySelector('#is-club-member')?.checked||false;
    const clubPhone=document.querySelector('#club-member-phone')?.value.trim()||'';
    const normalizedClubPhone=clubPhone.replace(/\D/g,'').slice(-10);
    if(isClubMember&&normalizedClubPhone.length!==10){say('Escribe los 10 dígitos del celular registrado en tu membresía.','error');return;}
    const notes=notesBase;

    if(!service_id||!date||!start_time||!provider_id||!customer_name||!phone){
      say('Completa todos los campos obligatorios.','error');
      return;
    }

    const btn=form.querySelector('button[type=submit]');
    btn.disabled=true;
    btn.textContent='Enviando solicitud…';

    const {data,error}=await db.rpc('request_appointment',{
      p_service_id:service_id,
      p_provider_id:provider_id,
      p_date:date,
      p_start_time:start_time,
      p_customer_name:customer_name,
      p_phone:phone,
      p_notes:notes||null,
      p_is_club_member:isClubMember,
      p_club_phone:isClubMember?normalizedClubPhone:null
    });

    btn.disabled=false;
    btn.innerHTML='Enviar solicitud <span>→</span>';

    if(error){
      const detail=String(error.message||'');
      const friendly=detail.includes('CLUB_MEMBER_NOT_FOUND')?'El número no corresponde a un socio registrado. Revisa el celular o desmarca la opción si no eres socio.':detail.includes('CLUB_PHONE_INVALID')?'Escribe los 10 dígitos del celular registrado en el Club.':detail.includes('SLOT_TAKEN')?'Ese horario acaba de ocuparse. Elige otro, por favor.':'No se pudo enviar la solicitud. Verifica los datos e inténtalo otra vez.';
      say(friendly,'error');
      await loadTimes();
      return;
    }

    try {
      const { error: telegramError } = await db.functions.invoke('super-endpoint', {
        body: {
          appointment_id: data,
          customer_name,
          appointment_date: date,
          start_time
        }
      });

      if (telegramError) {
        let detail = telegramError.message || 'Error desconocido';
        let status = '';
        try {
          status = telegramError.context?.status ? ` HTTP ${telegramError.context.status}` : '';
          const body = await telegramError.context?.json();
          if (body?.message || body?.error) detail = body.message || body.error;
        } catch (_) {}
        console.error('No se pudo enviar la notificación:', status, detail);
      }
    } catch (err) {
      console.error('Error al notificar por Telegram:', err);
    }

    const { data: shortCode, error: shortCodeError } = await db.rpc('get_appointment_public_code', {
      p_appointment_id: data
    });
    if (shortCodeError || !shortCode) {
      console.error('No se pudo recuperar el código corto:', shortCodeError);
      say('¡Solicitud enviada! Tu cita está pendiente. Escríbenos por WhatsApp para obtener tu código de consulta.','success');
    } else {
      bookingCodeValue.textContent = shortCode;
      bookingCodeBox.hidden = false;
      say('¡Solicitud enviada! Tu cita todavía está pendiente. Guarda tu código y consulta el estado junto con tu teléfono en la sección «Consultar cita».','success');
    }
    form.reset();
    if(clubPhoneWrap)clubPhoneWrap.hidden=true;
    if(clubPhoneInput){clubPhoneInput.required=false;clubPhoneInput.disabled=true;}
    if(clubCheck)clubCheck.checked=false;
    timeSelect.disabled=true;
    timeSelect.innerHTML='<option value="">Primero elige servicio y fecha</option>';
  });

  if (copyBookingCode) {
    copyBookingCode.addEventListener('click', async () => {
      const code = bookingCodeValue.textContent.trim();
      try {
        await navigator.clipboard.writeText(code);
        copyBookingCode.textContent = 'Copiado';
        setTimeout(() => { copyBookingCode.textContent = 'Copiar código'; }, 1800);
      } catch (_) {
        say('No se pudo copiar automáticamente. Selecciona el código y cópialo.','error');
      }
    });
  }

  load();
})();
