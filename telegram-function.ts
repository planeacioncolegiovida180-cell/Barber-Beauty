// Barber & Beauty - Telegram con botones Confirmar / Rechazar
// Pega este archivo completo en el editor de la Edge Function cuyo Invoke URL termina en /super-endpoint.
// En Supabase, configura Verify JWT = OFF para que Telegram pueda enviar sus callbacks.
// Secretos requeridos: TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY están disponibles automáticamente en Edge Functions.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!token || !chatId || !supabaseUrl || !serviceKey) {
    return json({ error: "Faltan secretos de Telegram o Supabase en la función." }, 500);
  }

  const telegram = async (method: string, body: unknown) => {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.description || "Telegram API error");
    return result;
  };

  try {
    const payload = await req.json();

    // Telegram envía aquí las pulsaciones de los botones.
    if (payload.callback_query) {
      const callback = payload.callback_query;
      const message = callback.message;
      const senderId = String(callback.from?.id ?? "");
      const messageChatId = String(message?.chat?.id ?? "");

      // Solo acepta acciones desde el chat privado autorizado.
      if (messageChatId !== String(chatId) || senderId !== String(chatId)) {
        await telegram("answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "No tienes autorización para modificar esta cita.",
          show_alert: true,
        });
        return json({ ok: true });
      }

      const match = /^(confirm|reject):([0-9a-f-]{36})$/i.exec(String(callback.data || ""));
      if (!match) {
        await telegram("answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "Acción no reconocida.",
          show_alert: true,
        });
        return json({ ok: true });
      }

      const newStatus = match[1] === "confirm" ? "confirmed" : "cancelled";
      const appointmentId = match[2];

      const updateResponse = await fetch(
        `${supabaseUrl}/rest/v1/appointments?id=eq.${appointmentId}&status=eq.pending`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "apikey": serviceKey,
            "Authorization": `Bearer ${serviceKey}`,
            "Prefer": "return=representation",
          },
          body: JSON.stringify({ status: newStatus }),
        },
      );
      const rows = await updateResponse.json();
      if (!updateResponse.ok) throw new Error(JSON.stringify(rows));

      if (!Array.isArray(rows) || rows.length === 0) {
        await telegram("answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "Esta cita ya fue atendida o ya no existe.",
          show_alert: true,
        });
        return json({ ok: true });
      }

      const label = newStatus === "confirmed" ? "CONFIRMADA" : "RECHAZADA";
      const oldText = String(message.text || "");
      const cleanText = oldText.replace(/\n\nEstado: .+$/s, "");
      await telegram("editMessageText", {
        chat_id: chatId,
        message_id: message.message_id,
        text: `${cleanText}\n\nEstado: ${label}`,
      });
      await telegram("answerCallbackQuery", {
        callback_query_id: callback.id,
        text: newStatus === "confirmed" ? "Cita confirmada." : "Cita rechazada.",
      });
      return json({ ok: true });
    }

    // Una reserva nueva llega desde la página web.
    const appointmentId = String(payload.appointment_id || "");
    const customerName = String(payload.customer_name || "Cliente");
    const appointmentDate = String(payload.appointment_date || "");
    const startTime = String(payload.start_time || "").slice(0, 5);

    if (!/^[0-9a-f-]{36}$/i.test(appointmentId)) {
      return json({ error: "No se recibió un ID de cita válido." }, 400);
    }

    // Configura el webhook para recibir las pulsaciones de los botones.
    const functionUrl = `${supabaseUrl}/functions/v1/super-endpoint`;
    await telegram("setWebhook", { url: functionUrl, allowed_updates: ["callback_query"] });

    await telegram("sendMessage", {
      chat_id: chatId,
      text: `📅 Nueva solicitud de cita\n\n👤 Cliente: ${customerName}\n🗓️ Fecha: ${appointmentDate}\n🕒 Hora: ${startTime}\n\nEstado: PENDIENTE`,
      reply_markup: {
        inline_keyboard: [[
          { text: "✅ Confirmar cita", callback_data: `confirm:${appointmentId}` },
          { text: "❌ Rechazar cita", callback_data: `reject:${appointmentId}` },
        ]],
      },
    });

    return json({ ok: true });
  } catch (error) {
    console.error("Barber & Beauty Telegram:", error);
    return json({ error: error instanceof Error ? error.message : "Error interno" }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
