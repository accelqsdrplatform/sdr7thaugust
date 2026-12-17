import { supabase } from '../lib/supabase';

export async function logEmailResponse(contactId, ownerId, responseType, respondedAt) {
  try {
    const at = respondedAt || new Date().toISOString();
    const { data: email } = await supabase
      .from('emails')
      .select('id')
      .eq('contact_id', contactId)
      .lte('sent_at', at)
      .order('sent_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    // A contact can only have one *current* response at a time. This is
    // enforced atomically via upsert on the contact_id unique constraint,
    // so two near-simultaneous calls (e.g. from Contacts.jsx and
    // ContactDetail.jsx) can no longer both succeed and leave duplicate rows.
    await supabase.from('email_responses').upsert({
      contact_id: contactId,
      email_id: email?.id || null,
      owner_id: ownerId,
      response_type: responseType,
      responded_at: at,
    }, { onConflict: 'contact_id' });
  } catch (e) {
    console.error('logEmailResponse failed', e);
  }
}

export async function clearEmailResponse(contactId) {
  try {
    await supabase.from('email_responses').delete().eq('contact_id', contactId);
  } catch (e) {
    console.error('clearEmailResponse failed', e);
  }
}

// Responses that mean "stop": the person is not a live opportunity, so they
// leave the follow-up queue entirely. Warm and Prospect are deliberately NOT
// here -- those stay visible so the rep can keep the conversation going, and
// the queue's stale-reply nudge can still surface them.
export const STOP_RESPONSES = ['not_interested', 'cold', 'negative'];

// Any response at all means a human answered, so nothing further should go out
// on its own: the scheduled follow-up is cleared and any templated sequence is
// ended. Before this, marking a response only wrote response_type, and the
// queue (which filters on status) kept serving the contact up -- which is how
// someone who said "not interested" still received two more emails.
//
// The rep can still write to them deliberately; what stops is the automation.
export async function stopSequenceForResponse(contactId, actorId, responseType) {
  try {
    const stops = STOP_RESPONSES.includes(responseType);
    const { data: before } = await supabase
      .from('contacts').select('status').eq('id', contactId).maybeSingle();

    const update = { next_followup: null, updated_at: new Date().toISOString() };
    if (stops) update.status = 'unsubscribed';
    await supabase.from('contacts').update(update).eq('id', contactId);

    await supabase.from('template_assignments')
      .update({ status: 'completed' })
      .eq('contact_id', contactId).eq('status', 'active');

    await supabase.from('activity_log').insert({
      actor_id: actorId,
      contact_id: contactId,
      activity_type: 'status_changed',
      details: {
        status: stops ? 'unsubscribed' : (before?.status || null),
        reason: 'response recorded (' + responseType + '); automatic follow-ups stopped',
        previous_status: before?.status || null,
      },
    });
  } catch (e) {
    console.error('stopSequenceForResponse failed', e);
  }
}
