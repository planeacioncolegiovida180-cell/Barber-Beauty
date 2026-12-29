(() => {
  const cfg = window.BB_CONFIG || {};
  const ready = cfg.SUPABASE_URL?.startsWith('https://') && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('PEGA_AQUI');
  const $ = (selector) => document.querySelector(selector);
  const login = $('#login'), panel = $('#panel'), cards = $('#appointments');
  const status = $('#status'), panelStatus = $('#panel-status');
  const providerFilter = $('#provider-filter');
  const attendedProviderFilter = $('#attended-provider-filter');
  const monthFilter = $('#month-filter');
  let db, providersLoaded = false, loading = false, allAppointments = [], statusFilter = 'all', providers = [];
  let selectedMonth;
  let attendanceFilter = 'all';

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);
  const localDate = (date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  };
  selectedMonth = localDate().slice(0, 7);
  const showMessage = (element, message, type = '') => {
    element.textContent = message;
    element.className = 'message ' + type;
  };
  const relation = (value) => Array.isArray(value) ? value[0] : value;
  const prettyDate = (value) => new Date(value + 'T12:00:00').toLocaleDateString('es-MX', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  });
  const timeText = (value) => String(value || '').slice(0, 5);
  const displayTime = (value) => new Date('2000-01-01T' + timeText(value) + ':00').toLocaleTimeString('es-MX', { hour:'numeric', minute:'2-digit' });
  const money = (value) => new Intl.NumberFormat('es-MX', { style:'currency', currency:'MXN', maximumFractionDigits:0 }).format(Number(value));
  const statusLabel = (value) => ({
    pending:'Pendiente', confirmed:'Confirmada', cancelled:'Cancelada'
  }[value] || value || 'Sin estado');
  const attendanceLabel = (value) => value === 'attended' ? 'Atendida' : value === 'no_show' ? 'No atendida' : 'Sin registrar';

  function monthLabel(value) {
    const [year, month] = value.split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString('es-MX', { month:'long', year:'numeric' });
  }

  function populateMonthOptions(data) {
    const months = new Set([localDate().slice(0, 7), selectedMonth]);
    (data || []).forEach(item => {
      if (item.appointment_date) months.add(String(item.appointment_date).slice(0, 7));
    });
    monthFilter.innerHTML = '<option value="all">Todos los meses</option>';
    [...months].filter(Boolean).sort((a,b) => b.localeCompare(a)).forEach(month => {
      const option = document.createElement('option');
      option.value = month;
      option.textContent = monthLabel(month);
      monthFilter.appendChild(option);
    });
    monthFilter.value = selectedMonth === 'all' || months.has(selectedMonth) ? selectedMonth : 'all';
    selectedMonth = monthFilter.value;
  }

  async function loadProviders() {
    if (providersLoaded) return;
    const { data, error } = await db.from('providers').select('id,name').order('name');
    if (error) {
      showMessage(panelStatus, 'No se pudo cargar la lista de profesionales: ' + error.message, 'error');
      return;
    }
    providers = data || [];
    providers.forEach(provider => {
      [providerFilter, attendedProviderFilter].forEach(select => {
        const option = document.createElement('option');
        option.value = provider.id;
        option.textContent = provider.name;
        select.appendChild(option);
      });
    });
    providersLoaded = true;
  }

  function renderAppointments(data) {
    const monthData = selectedMonth === 'all'
      ? data
      : data.filter(item => String(item.appointment_date || '').slice(0, 7) === selectedMonth);
    const counts = { total:monthData.length, pending:0, confirmed:0, cancelled:0 };
    monthData.forEach(item => { if (Object.prototype.hasOwnProperty.call(counts,item.status)) counts[item.status]++; });
    const confirmedData = monthData.filter(item => item.status === 'confirmed');
    const attendanceCounts = {
      attended: confirmedData.filter(item => item.attendance_status === 'attended').length,
      no_show: confirmedData.filter(item => item.attendance_status === 'no_show').length,
      unmarked: confirmedData.filter(item => !item.attendance_status).length
    };
    $('#count-confirmed-all').textContent = confirmedData.length;
    $('#count-attended').textContent = attendanceCounts.attended;
    $('#count-no-show').textContent = attendanceCounts.no_show;
    $('#count-unmarked').textContent = attendanceCounts.unmarked;
    $('#confirmed-subfilters').hidden = statusFilter !== 'confirmed';
    document.querySelectorAll('[data-attendance-filter]').forEach(button => {
      button.classList.toggle('active', button.dataset.attendanceFilter === attendanceFilter);
      button.setAttribute('aria-pressed', String(button.dataset.attendanceFilter === attendanceFilter));
    });
    $('#count-total').textContent = counts.total;
    $('#count-pending').textContent = counts.pending;
    $('#count-confirmed').textContent = counts.confirmed;
    $('#count-cancelled').textContent = counts.cancelled;
    document.querySelectorAll('[data-status-filter]').forEach(button => {
      button.classList.toggle('active',button.dataset.statusFilter===statusFilter);
      button.setAttribute('aria-pressed',String(button.dataset.statusFilter===statusFilter));
    });
    let visible = statusFilter==='all' ? monthData : monthData.filter(item=>item.status===statusFilter);
    if (statusFilter === 'confirmed' && attendanceFilter !== 'all') {
      visible = visible.filter(item => attendanceFilter === 'unmarked' ? !item.attendance_status : item.attendance_status === attendanceFilter);
    }
    if (!visible.length) {
      const period = selectedMonth === 'all' ? 'en ningún mes' : 'en '+monthLabel(selectedMonth);
      const label = statusFilter==='all' ? 'No hay citas registradas '+period : 'No hay citas '+statusLabel(statusFilter).toLowerCase()+'s '+period;
      cards.innerHTML='<div class="agenda-empty"><h3>'+esc(label)+'</h3><p class="muted">Prueba con otro mes o selecciona “Todos los meses”.</p></div>';
      return;
    }
    cards.innerHTML=visible.map(appointment=>{
      const service=relation(appointment.services), provider=relation(appointment.assigned_provider), attendedProvider=relation(appointment.attended_provider);
      const phone=String(appointment.phone||'').replace(/\\D/g,'');
      const whatsappMessage=[
        '¡Hola, '+(appointment.customer_name||'').trim()+'! 👋','',
        appointment.status==='confirmed'?'¡Tu cita en Barber & Beauty está confirmada!':appointment.status==='cancelled'?'Queremos informarte sobre el estado de tu cita en Barber & Beauty.':'Recibimos tu solicitud de cita en Barber & Beauty.',
        '',
        '📅 Fecha: '+prettyDate(appointment.appointment_date),
        '🕒 Hora: '+displayTime(appointment.start_time),'',
        appointment.status==='confirmed'?'Será un gusto recibirte y brindarte una excelente atención. Queremos que disfrutes tu experiencia y salgas encantado(a) con el resultado.':appointment.status==='cancelled'?'Si deseas agendar una nueva visita, será un gusto ayudarte.':'En breve nos pondremos en contacto contigo para confirmar tu horario.',
        appointment.status==='confirmed'?'¡Te esperamos! 💈✨':''
      ].join('\\n');
      const whatsapp=phone?'https://api.whatsapp.com/send?'+new URLSearchParams({phone:'52'+phone,text:whatsappMessage}).toString():'';
      const statusClass='status-'+(['pending','confirmed','cancelled'].includes(appointment.status)?appointment.status:'pending');
      const actions=[];
      if(appointment.status==='pending') actions.push('<button class="filter" type="button" data-id="'+esc(appointment.id)+'" data-status="confirmed">Confirmar cita</button>');
      if(appointment.status==='confirmed') {
        actions.push('<span class="status-pill attendance-'+(appointment.attendance_status || 'unmarked')+'">'+esc(attendanceLabel(appointment.attendance_status))+'</span>');
        actions.push('<label class="attended-provider-field">¿Quién atendió? <select data-attended-by="'+esc(appointment.id)+'"><option value="">Seleccionar profesional</option>'+providers.map(p=>'<option value="'+esc(p.id)+'" '+(appointment.attended_by_provider_id===p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>');
        actions.push('<button class="filter" type="button" data-id="'+esc(appointment.id)+'" data-attendance="attended">'+(appointment.attendance_status==='attended'?'✓ Atendida':'Marcar atendida')+'</button>');
        actions.push('<button class="filter" type="button" data-id="'+esc(appointment.id)+'" data-attendance="no_show">'+(appointment.attendance_status==='no_show'?'✓ No atendida':'Marcar no atendida')+'</button>');
      }
      if(appointment.status!=='cancelled') actions.push('<button class="filter" type="button" data-id="'+esc(appointment.id)+'" data-status="cancelled">Cancelar cita</button>');
      return '<article class="appointment-card"><div class="service-top"><span class="status-pill '+statusClass+'">'+esc(statusLabel(appointment.status))+'</span><span class="service-price">'+(service?.price!=null?esc(money(service.price))+' MXN':'')+'</span></div>'+
        '<div class="appointment-time">'+esc(prettyDate(appointment.appointment_date))+' · '+esc(displayTime(appointment.start_time))+' – '+esc(displayTime(appointment.end_time))+'</div>'+
        '<h4>'+esc(appointment.customer_name)+'</h4><p>'+esc(service?.name||'Servicio')+'<br>Profesional asignado: '+esc(provider?.name||'Sin asignar')+(attendedProvider?'<br>Atendió: '+esc(attendedProvider.name):'')+'<br>Teléfono: '+esc(appointment.phone)+(appointment.notes?'<br>Notas: '+esc(appointment.notes):'')+'</p>'+
        '<div class="appointment-actions">'+(whatsapp?'<a class="filter" href="'+esc(whatsapp)+'" target="_blank" rel="noopener">Abrir WhatsApp</a>':'')+actions.join('')+'</div></article>';
    }).join('');
    cards.querySelectorAll('select[data-attended-by]').forEach(select=>{
      select.addEventListener('change',async()=>{
        const providerId=select.value||null;
        select.disabled=true;
        const update={
          attended_by_provider_id:providerId,
          attendance_status:providerId?'attended':null,
          attendance_updated_at:new Date().toISOString()
        };
        const {error}=await db.from('appointments').update(update).eq('id',select.dataset.attendedBy);
        if(error){
          showMessage(panelStatus,'No se pudo guardar quién atendió la cita: '+error.message,'error');
          select.disabled=false;
          return;
        }
        showMessage(panelStatus,'Profesional que atendió guardado correctamente.','success');
        await refresh();
      });
    });
    cards.querySelectorAll('button[data-id]').forEach(button=>{
      button.addEventListener('click',async()=>{
        const update = button.dataset.attendance
          ? {
              attendance_status: button.dataset.attendance,
              attendance_updated_at: new Date().toISOString(),
              ...(button.dataset.attendance === 'no_show' ? { attended_by_provider_id: null } : {})
            }
          : { status: button.dataset.status };
        const action = button.dataset.attendance === 'attended' ? 'marcar como atendida' : button.dataset.attendance === 'no_show' ? 'marcar como no atendida' : button.dataset.status === 'confirmed' ? 'confirmar' : 'cancelar';
        if(!window.confirm('¿Deseas '+action+' esta cita?')) return;
        button.disabled=true;
        const {error}=await db.from('appointments').update(update).eq('id',button.dataset.id);
        if(error){showMessage(panelStatus,'No se pudo actualizar la cita: '+error.message,'error');button.disabled=false;}
        else{showMessage(panelStatus,'Cita actualizada correctamente.','success');await refresh();}
      });
    });
  }

  async function refresh() {
    if(loading||!db) return;
    loading=true;
    showMessage(panelStatus,'Cargando todas las citas…');
    let query=db.from('appointments')
      .select('id,service_id,provider_id,attended_by_provider_id,customer_name,phone,appointment_date,start_time,end_time,status,attendance_status,notes,created_at,services(name,price),assigned_provider:providers!appointments_provider_id_fkey(name),attended_provider:providers!appointments_attended_by_provider_id_fkey(name)')
      .order('appointment_date',{ascending:false}).order('start_time',{ascending:true});
    if(providerFilter.value!=='all') query=query.eq('provider_id',providerFilter.value);
    if(attendedProviderFilter.value!=='all') query=query.eq('attended_by_provider_id',attendedProviderFilter.value);
    const {data,error}=await query;
    loading=false;
    if(error){showMessage(panelStatus,'No se pudieron cargar las citas: '+error.message,'error');cards.innerHTML='';return;}
    allAppointments=data||[];
    populateMonthOptions(allAppointments);
    showMessage(panelStatus,allAppointments.length+' cita(s) cargada(s).');
    renderAppointments(allAppointments);
  }

  async function openSession() {
    const { data, error } = await db.auth.getSession();
    if (error) showMessage(status, 'No se pudo verificar la sesión: ' + error.message, 'error');
    const active = !!data?.session;
    login.hidden = active;
    panel.hidden = !active;
    if (active) {
      selectedMonth = localDate().slice(0, 7);
      attendanceFilter = 'all';
      await loadProviders();
      await refresh();
    }
  }

  if (!ready || !window.supabase) {
    showMessage(status, 'Primero configura config.js y Supabase siguiendo LEEME.txt.', 'error');
    login.querySelector('button').disabled = true;
    return;
  }

  db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  login.addEventListener('submit', async event => {
    event.preventDefault();
    const button = login.querySelector('button[type="submit"]');
    button.disabled = true;
    showMessage(status, 'Iniciando sesión…');
    const { error } = await db.auth.signInWithPassword({
      email: $('#email').value,
      password: $('#password').value
    });
    button.disabled = false;
    if (error) showMessage(status, 'No pudimos iniciar sesión. Revisa tus datos.', 'error');
    else {
      showMessage(status, 'Sesión iniciada.', 'success');
      await openSession();
    }
  });

  $('#logout').addEventListener('click', async () => {
    await db.auth.signOut();
    login.hidden = false;
    panel.hidden = true;
    showMessage(status, 'Sesión cerrada.');
  });
  $('#refresh').addEventListener('click',refresh);
  providerFilter.addEventListener('change',refresh);
  attendedProviderFilter.addEventListener('change',refresh);
  monthFilter.addEventListener('change',()=>{
    selectedMonth=monthFilter.value;
    renderAppointments(allAppointments);
  });
  document.querySelectorAll('[data-status-filter]').forEach(button=>{
    button.addEventListener('click',()=>{
      statusFilter=button.dataset.statusFilter;
      attendanceFilter='all';
      renderAppointments(allAppointments);
    });
  });
  document.querySelectorAll('[data-attendance-filter]').forEach(button=>{
    button.addEventListener('click',()=>{
      attendanceFilter=button.dataset.attendanceFilter;
      renderAppointments(allAppointments);
    });
  });

  db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      login.hidden = false;
      panel.hidden = true;
    } else if (session && panel.hidden) {
      openSession();
    }
  });
  openSession();
})();