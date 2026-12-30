(() => {
  const cfg = window.BB_CONFIG || {};
  const ready = cfg.SUPABASE_URL?.startsWith('https://') && cfg.SUPABASE_ANON_KEY;
  const form = document.querySelector('#lookup-form');
  const codeInput = document.querySelector('#appointment-code');
  const phoneInput = document.querySelector('#lookup-phone');
  const message = document.querySelector('#lookup-message');
  const result = document.querySelector('#lookup-result');
  const say = (text, type='') => { message.textContent = text; message.className = 'message ' + type; };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const prettyDate = value => new Date(value + 'T12:00:00').toLocaleDateString('es-MX', {weekday:'long',year:'numeric',month:'long',day:'numeric'});
  const prettyTime = value => new Date('2000-01-01T' + String(value).slice(0,8)).toLocaleTimeString('es-MX',{hour:'numeric',minute:'2-digit'});
  const labels = {
    pending: {title:'Pendiente de confirmación', detail:'Recibimos tu solicitud. El equipo todavía debe confirmar tu horario.'},
    confirmed: {title:'¡Tu cita está confirmada!', detail:'Tu horario está reservado. ¡Te esperamos!'},
    cancelled: {title:'Cita cancelada', detail:'Esta cita fue cancelada. Puedes volver a reservar desde nuestra página.'}
  };
  if (!ready || !window.supabase) {
    say('No se pudo conectar con el sistema. Intenta más tarde.', 'error');
    form.querySelector('button').disabled = true;
    return;
  }
  const db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    result.hidden = true;
    result.innerHTML = '';
    const id = codeInput.value.trim().toUpperCase();
    const phone = phoneInput.value.trim();
    const button = form.querySelector('button[type="submit"]');
    if (!id || !phone) { say('Escribe el código y el teléfono.', 'error'); return; }
    button.disabled = true;
    button.textContent = 'Consultando…';
    say('');
    const {data,error} = await db.rpc('lookup_customer_appointment', {
      p_appointment_code: id,
      p_phone: phone
    });
    button.disabled = false;
    button.innerHTML = 'Consultar estado <span>→</span>';
    if (error) {
      console.error('Error al consultar cita:', error);
      say('No se pudo consultar en este momento. Intenta de nuevo.', 'error');
      return;
    }
    if (!data || !data.length) {
      say('No encontramos una cita con ese código y teléfono. Revisa los datos e inténtalo otra vez.', 'error');
      return;
    }
    const appointment = data[0];
    const state = labels[appointment.status] || {title:'Estado de la cita',detail:'Consulta con nuestro equipo si necesitas más información.'};
    result.innerHTML =
      '<h3>' + esc(state.title) + '</h3>' +
      '<span class="lookup-status ' + esc(appointment.status) + '">' + esc(appointment.status === 'pending' ? 'Pendiente' : appointment.status === 'confirmed' ? 'Confirmada' : 'Cancelada') + '</span>' +
      '<p class="lookup-details"><strong>Cliente:</strong> ' + esc(appointment.customer_name) + '<br>' +
      '<strong>Servicio:</strong> ' + esc(appointment.service_name) + '<br>' +
      '<strong>Profesional:</strong> ' + esc(appointment.provider_name) + '<br>' +
      '<strong>Fecha:</strong> ' + esc(prettyDate(appointment.appointment_date)) + '<br>' +
      '<strong>Hora:</strong> ' + esc(prettyTime(appointment.start_time)) + '</p>' +
      '<p class="lookup-help">' + esc(state.detail) + '</p>';
    result.hidden = false;
    say('Encontramos tu reservación.', 'success');
  });
})();