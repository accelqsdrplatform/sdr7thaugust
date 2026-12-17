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

// A rep marking "Not Interested" means the person said no. Before this,
// marking it only wrote response_type: contacts stayed at F1-F5 with a live
// next_followup, so the follow-up queue (which filters on status alone) kept
// serving them up and more emails went out. Marking it now actually stops the
// sequence, which is what everyone assumed the button already did.
export async function stopSequenceForNotInterested(contactId, actorId) {
  try {
    const { data: before } = await supabase
      .from('contacts').select('status').eq('id', contactId).maybeSingle();

    await supabase.from('contacts')
      .update({ status: 'unsubscribed', next_followup: null, updated_at: new Date().toISOString() })
      .eq('id', contactId);

    await supabase.from('template_assignments')
      .update({ status: 'completed' })
      .eq('contact_id', contactId).eq('status', 'active');

    await supabase.from('activity_log').insert({
      actor_id: actorId,
      contact_id: contactId,
      activity_type: 'status_changed',
      details: {
        status: 'unsubscribed',
        reason: 'marked not interested; sequence stopped',
        previous_status: before?.status || null,
      },
    });
  } catch (e) {
    console.error('stopSequenceForNotInterested failed', e);
  }
}
