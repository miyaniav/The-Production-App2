import {
  AuditLogEntry,
  AuditFieldChange,
  AuditEntityType,
  AuditActionType,
  AuditLogActor,
} from '../types/audit';

// Human-readable labels for entity fields
export const FIELD_LABELS: Record<string, string> = {
  // Quote fields
  eventName: 'Event Name',
  quoteNumber: 'Quote Number',
  clientName: 'Client Contact',
  clientCompany: 'Client Company',
  clientEmail: 'Client Email',
  venueName: 'Venue Name',
  venueAddress: 'Venue Address',
  loadInDate: 'Load-In Date',
  showStartDate: 'Show Start Date',
  showEndDate: 'Show End Date',
  strikeDate: 'Strike Date',
  status: 'Status',
  totalAmount: 'Total Amount ($)',
  equipmentSubtotal: 'Equipment Subtotal ($)',
  laborSubtotal: 'Labor Subtotal ($)',
  logisticsFee: 'Logistics Fee ($)',
  damageWaiverPercent: 'Damage Waiver (%)',
  taxPercent: 'Sales Tax (%)',
  clientDiscountPercent: 'Client Discount (%)',
  termsAccepted: 'Terms & Conditions Accepted',
  equipmentItems: 'Equipment Items Manifest',
  laborItems: 'Crew Labor Call List',
  pulledGearStatus: 'Pulled Equipment Status',
  internalNotes: 'Internal Notes',
  clientNotes: 'Client Notes',

  // Inventory fields
  sku: 'Item SKU',
  name: 'Asset Name',
  category: 'Equipment Category',
  subcategory: 'Subcategory',
  model: 'Model Number',
  totalQuantity: 'Total Fleet Count',
  availableQuantity: 'Available in Warehouse',
  onRentQuantity: 'Currently On-Rent',
  inRepairQuantity: 'In Repair / Shop',
  dayRate: 'Standard Day Rate ($)',
  weekRate: 'Weekly Rate ($)',
  replacementCost: 'Full Replacement Value ($)',
  locationBin: 'Warehouse Location Bin',
  barcode: 'Barcode / Asset Tag',
  powerWatts: 'Power Consumption (Watts)',
  weightLbs: 'Weight (Lbs)',
  lastServiceDate: 'Last Inspection Date',
  nextServiceDueDate: 'Next Service Due',

  // Schedule & Shift fields
  staffName: 'Assigned Crew Member',
  role: 'Production Crew Role',
  date: 'Call Date',
  startTime: 'Call Time (Start)',
  endTime: 'Wrap Time (End)',
  callType: 'Shift Type',
  rateType: 'Pay Structure',
  rate: 'Labor Pay Rate ($)',
  hours: 'Scheduled Hours',
  venue: 'Show Site Venue',
  assignedEquipment: 'Assigned Gear Pack',
};

/**
 * Computes deep field differences between two states of an object.
 */
export function computeEntityDiff(
  oldObj: Record<string, any>,
  updates: Record<string, any>,
  fieldsToIgnore: string[] = ['id', 'createdAt', 'updatedAt']
): AuditFieldChange[] {
  const changes: AuditFieldChange[] = [];

  for (const [key, newVal] of Object.entries(updates)) {
    if (fieldsToIgnore.includes(key)) continue;
    const oldVal = oldObj[key];

    // Check if values actually differ
    const isDifferent =
      typeof newVal === 'object' && newVal !== null
        ? JSON.stringify(oldVal) !== JSON.stringify(newVal)
        : oldVal !== newVal;

    if (isDifferent && oldVal !== undefined) {
      let formattedOld = oldVal;
      let formattedNew = newVal;

      // Friendly string formatting for arrays
      if (Array.isArray(oldVal) && Array.isArray(newVal)) {
        formattedOld = `${oldVal.length} item(s)`;
        formattedNew = `${newVal.length} item(s)`;
      } else if (typeof oldVal === 'boolean') {
        formattedOld = oldVal ? 'Yes' : 'No';
        formattedNew = newVal ? 'Yes' : 'No';
      }

      changes.push({
        field: key,
        fieldLabel: FIELD_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase()),
        oldValue: formattedOld,
        newValue: formattedNew,
      });
    }
  }

  return changes;
}

/**
 * Initial historical seed audit entries for existing mock quotes, inventory, and shifts.
 */
export const initialAuditLogs: AuditLogEntry[] = [];
