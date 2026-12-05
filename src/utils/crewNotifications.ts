import { LaborShift, StaffMember } from '../types';

export type BrowserPushPermissionState = NotificationPermission | 'unsupported';

export function getBrowserPushPermission(): BrowserPushPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserPushPermission(): Promise<BrowserPushPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission || 'denied';
  }
}

export function dispatchBrowserPushNotification(params: {
  title: string;
  body: string;
  tag?: string;
}): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(params.title, {
      body: params.body,
      tag: params.tag,
    });
    return true;
  } catch {
    return false;
  }
}

export function buildShiftStatusNotificationContent(params: {
  shift: LaborShift;
  staffMember?: StaffMember;
  previousStatus?: string;
  customNote?: string;
}): { title: string; message: string; subject: string } {
  const { shift, staffMember, previousStatus, customNote } = params;
  const recipientName = staffMember?.name || shift.staffName || 'Crew Member';
  const statusTransition =
    previousStatus && previousStatus !== shift.status
      ? `${previousStatus} → ${shift.status}`
      : shift.status;

  const title = `Shift ${shift.status}: ${shift.eventName} (${shift.date})`;
  const subject = `[In The Wind AV] Shift ${shift.status} — ${shift.eventName} (${shift.date} ${shift.startTime})`;

  const baseMessage = `${recipientName} (${shift.role}) call status updated (${statusTransition}) for ${shift.eventName} at ${shift.venue} on ${shift.date}, ${shift.startTime}–${shift.endTime}.`;
  const noteSuffix = customNote?.trim()
    ? ` Note: ${customNote.trim()}`
    : shift.notes?.trim()
    ? ` Call Notes: ${shift.notes.trim()}`
    : '';

  return {
    title: title.slice(0, 250),
    subject,
    message: `${baseMessage}${noteSuffix}`.slice(0, 2000),
  };
}
