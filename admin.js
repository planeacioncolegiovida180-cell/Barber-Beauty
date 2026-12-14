(() => {
  const cfg = window.BB_CONFIG || {};
  const ready = cfg.SUPABASE_URL?.startsWith('https://') && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('PEGA_AQUI');
  const $ = (selector) => document.querySelector(selector);
  const login = $('#login'), panel = $('#panel'), cards = $('#appointments');
  const status = $('#status'), panelStatus = $('#panel-status');
  const dateInput = $('#agenda-date'), providerFilter = $('#provider-filter');
  let db, providersLoaded = false, loading = false;

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);
  const localDate = (date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  };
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

  async function loadProviders() {
    if (providersLoaded) return;
    const { data, error } = await db.from('providers').select('id,name').order('name');
    if (error) {
      showMessage(panelStatus, 'No se pudo cargar la lista de profesionales: ' + error.message, 'error');
      return;
    }
    (data || []).forEach(provider => {
      const option = document.createElement('option');
      option.value = provider.id;
      option.textContent = provider.name;
      providerFilter.appendChild(option);
    });
    providersLoaded = true;
  }

  function renderAppointments(data) {
    const counts = { total:data.length, pending:0, confirmed:0, cancelled:0 };
    data.forEach(item => {
      if (Object.prototype.hasOwnProperty.call(counts, item.status)) counts[item.status]++;
    });
    $('#count-total').textContent = counts.total;
    $('#count-pending').textContent = counts.pending;
    $('#count-confirmed').textContent = counts.confirmed;
    $('#count-cancelled').textContent = counts.cancelled;

    if (!data.length) {
      cards.innerHTML = '<div class="agenda-empty"><h3>No hay citas para este día</h3><p class="muted">Cuando un cliente reserve, aparecerá aquí.</p></div>';
      return;
    }

    cards.innerHTML = data.map(appointment => {
      const service = relation(appointment.services);
      const provider = relation(appointment.providers);
      const phone = String(appointment.phone || '').replace(/\\D/g, '');
      const whatsappMessage = [
        '¡Hola, ' + (appointment.customer_name || '').trim() + '! \uD83D\uDC4B',
        '',
        appointment.status === 'confirmed' ? '¡Tu cita en Barber & Beauty está confirmada!' : appointment.status === 'cancelled' ? 'Queremos informarte sobre el estado de tu cita en Barber & Beauty.' : 'Recibimos tu solicitud de cita en Barber & Beauty.',
        '',
        '\uD83D\uDCC5 Fecha: ' + prettyDate(appointment.appointment_date),
        '\uD83D\uDD52 Hora: ' + new Date('2000-01-01T' + timeText(appointment.start_time) + ':00').toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }),
        '',
        appointment.status === 'confirmed' ? 'Será un gusto recibirte y brindarte una excelente atención. Queremos que disfrutes tu experiencia y salgas encantado(a) con el resultado.' : appointment.status === 'cancelled' ? 'Si deseas agendar una nueva visita, será un gusto ayudarte.' : 'En breve nos pondremos en contacto contigo para confirmar tu horario.',
        appointment.status === 'confirmed' ? '¡Te esperamos! ' + String.fromCodePoint(0x1F488, 0x2728) : ''
      ].join('\n');
      const whatsapp = phone ? 'https://api.whatsapp.com/send?' + new URLSearchParams({ phone: '52' + phone, text: whatsappMessage }).toString() : '';
      const statusClass = 'status-' + (['pending','confirmed','cancelled'].includes(appointment.status) ? appointment.status : 'pending');
      const actions = [];
      if (appointment.status === 'pending') {
        actions.push('<button class="filter" type="button" data-id="' + esc(appointment.id) + '" data-status="confirmed">Confirmar cita</button>');
      }
      if (appointment.status !== 'cancelled') {
        actions.push('<button class="filter" type="button" data-id="' + esc(appointment.id) + '" data-status="cancelled">Cancelar cita</button>');
      }
      return '<article class="appointment-card">' +
        '<div class="service-top"><span class="status-pill ' + statusClass + '">' + esc(statusLabel(appointment.status)) + '</span>' +
        '<span class="service-price">' + (service?.price != null ? esc(money(service.price)) + ' MXN' : '') + '</span></div>' +
        '<div class="appointment-time">' + esc(displayTime(appointment.start_time)) + ' – ' + esc(displayTime(appointment.end_time)) + '</div>' +
        '<h4>' + esc(appointment.customer_name) + '</h4>' +
        '<p>' + esc(service?.name || 'Servicio') + ' · ' + esc(provider?.name || 'Profesional') + '<br>' +
        'Teléfono: ' + esc(appointment.phone) +
        (appointment.notes ? '<br>Notas: ' + esc(appointment.notes) : '') + '</p>' +
        '<div class="appointment-actions">' +
        (whatsapp ? '<a class="filter" href="' + esc(whatsapp) + '" target="_blank" rel="noopener">Abrir WhatsApp</a>' : '') +
        actions.join('') + '</div></article>';
    }).join('');

    cards.querySelectorAll('button[data-id]').forEach(button => {
      button.addEventListener('click', async () => {
        const action = button.dataset.status === 'confirmed' ? 'confirmar' : 'cancelar';
        if (!window.confirm('¿Deseas ' + action + ' esta cita?')) return;
        button.disabled = true;
        const { error } = await db.from('appointments')
          .update({ status: button.dataset.status }).eq('id', button.dataset.id);
        if (error) {
          showMessage(panelStatus, 'No se pudo actualizar la cita: ' + error.message, 'error');
          button.disabled = false;
        } else {
          showMessage(panelStatus, 'Cita actualizada correctamente.', 'success');
          await refresh();
        }
      });
    });
  }

  async function refresh() {
    if (loading || !db || !dateInput.value) return;
    loading = true;
    showMessage(panelStatus, 'Cargando agenda…');
    $('#agenda-label').textContent = prettyDate(dateInput.value);
    let query = db.from('appointments')
      .select('id,service_id,provider_id,customer_name,phone,appointment_date,start_time,end_time,status,notes,created_at,services(name,price),providers(name)')
      .eq('appointment_date', dateInput.value)
      .order('start_time', { ascending:true });
    if (providerFilter.value !== 'all') query = query.eq('provider_id', providerFilter.value);
    const { data, error } = await query;
    loading = false;
    if (error) {
      showMessage(panelStatus, 'No se pudo cargar la agenda: ' + error.message, 'error');
      cards.innerHTML = '';
      return;
    }
    showMessage(panelStatus, '');
    renderAppointments(data || []);
  }

  async function openSession() {
    const { data, error } = await db.auth.getSession();
    if (error) showMessage(status, 'No se pudo verificar la sesión: ' + error.message, 'error');
    const active = !!data?.session;
    login.hidden = active;
    panel.hidden = !active;
    if (active) {
      if (!dateInput.value) dateInput.value = localDate();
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
  $('#previous-day').addEventListener('click', () => {
    const date = new Date(dateInput.value + 'T12:00:00');
    date.setDate(date.getDate() - 1);
    dateInput.value = localDate(date);
    refresh();
  });
  $('#next-day').addEventListener('click', () => {
    const date = new Date(dateInput.value + 'T12:00:00');
    date.setDate(date.getDate() + 1);
    dateInput.value = localDate(date);
    refresh();
  });
  $('#today').addEventListener('click', () => { dateInput.value = localDate(); refresh(); });
  $('#refresh').addEventListener('click', refresh);
  dateInput.addEventListener('change', refresh);
  providerFilter.addEventListener('change', refresh);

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