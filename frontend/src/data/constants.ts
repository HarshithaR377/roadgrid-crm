import type { ChargerModelDef } from '@/types/charger';
import type { ComplaintCategory, Priority } from '@/types/common';

export const SLA_HOURS: Record<Priority, number> = {
  Critical: 1,
  High: 4,
  Medium: 8,
  Low: 24,
};

export const TROUBLESHOOTING_STEPS: Record<ComplaintCategory, string[]> = {
  'Charger Not Working': [
    'Check incoming power supply',
    'Check emergency stop button',
    'Check MCB / isolator switch',
    'Check charger display for error code',
    'Check communication / network status',
    'Check charging connector for damage',
    'Check backend server connectivity',
  ],
  'Charging Failure': [
    'Verify vehicle connector lock',
    'Check charging cable continuity',
    'Check ground fault (RCD) status',
    'Verify OCPP session handshake',
    'Check charger firmware version',
    'Inspect connector pins for wear',
  ],
  'App Not Working': [
    'Confirm app version is latest',
    'Check customer network connectivity',
    'Verify charger is online on backend',
    'Clear app cache and re-login',
    'Check push notification / OTP delivery',
  ],
  'RFID Issue': [
    'Verify RFID card is registered',
    'Check card reader hardware status',
    'Re-sync RFID whitelist from backend',
    'Test with a known-working card',
    'Check reader firmware version',
  ],
  'Display Issue': [
    'Check display cable connection',
    'Check display power rail',
    'Test display backlight',
    'Check for physical screen damage',
    'Reboot charger controller board',
  ],
  'Payment Issue': [
    'Verify payment gateway status',
    'Check linked wallet / card details',
    'Re-check transaction logs on backend',
    'Verify GST / invoice generation',
    'Test with alternate payment mode',
  ],
  'Connectivity Issue': [
    'Check SIM / network signal strength',
    'Check router / gateway status',
    'Ping charger from NOC',
    'Check APN configuration',
    'Restart communication module',
  ],
  'Installation Issue': [
    'Verify site civil work completion',
    'Check earthing and voltage readings',
    'Verify cable sizing and routing',
    'Check mounting and enclosure sealing',
    'Confirm commissioning checklist sign-off',
  ],
  'Physical Damage': [
    'Inspect enclosure for cracks / dents',
    'Check connector and cable damage',
    'Check for water ingress',
    'Photograph damage for insurance/warranty',
    'Assess safety before re-energising',
  ],
  Overheating: [
    'Check ambient ventilation around unit',
    'Check internal fan operation',
    'Check power module temperature logs',
    'Inspect for loose high-current connections',
    'Check load derating settings',
  ],
  Other: [
    'Gather detailed complaint information',
    'Reproduce issue if possible',
    'Check charger status on backend',
    'Consult knowledge base for similar cases',
  ],
};

export const ESCALATION_REASONS = [
  'Engineer unable to resolve at site level, requires backend firmware fix',
  'Repeat complaint within 7 days, needs senior review',
  'Suspected hardware fault requiring component replacement',
  'Customer requesting management-level attention',
];

export const CHARGER_MODELS: ChargerModelDef[] = [
  { key: 'AC7', label: 'AC Type 2 – 7.4 kW', type: 'AC', power: '7.4 kW' },
  { key: 'DC60', label: 'DC Fast Charger – 60 kW', type: 'DC', power: '60 kW' },
  { key: 'DC120', label: 'DC Fast Charger – 120 kW', type: 'DC', power: '120 kW' },
];

function descriptionFor(category: ComplaintCategory, customerName: string, chargerId: string): string {
  const map: Record<ComplaintCategory, string> = {
    'Charging Failure': `Charging session stops midway at ${customerName} site. Charger ${chargerId} shows fault after ~10 minutes of charging.`,
    'Charger Not Working': `Charger ${chargerId} at ${customerName} is completely unresponsive. Display is blank and no power output.`,
    'App Not Working': `Customer unable to start charging session from RoadGrid app for charger ${chargerId}. App shows "session failed" error.`,
    'Connectivity Issue': `Charger ${chargerId} frequently going offline on the backend dashboard, affecting remote monitoring.`,
    'RFID Issue': `RFID card not being recognised at charger ${chargerId}. Customer has tried two different registered cards.`,
    'Display Issue': `Charger ${chargerId} screen is flickering and occasionally goes blank during a charging session.`,
    'Payment Issue': `Customer was charged twice for a single session on charger ${chargerId}. Requesting refund and investigation.`,
    Overheating: `Charger ${chargerId} enclosure becomes very hot to touch during fast charging, engineer visit requested.`,
    'Installation Issue': `New installation at ${customerName} site pending civil work sign-off before commissioning of charger ${chargerId}.`,
    'Physical Damage': `Charger ${chargerId} connector cable found damaged, likely due to vehicle reversing into the unit.`,
    Other: `General service request raised for charger ${chargerId} at ${customerName}.`,
  };
  return map[category] ?? map.Other;
}

function diagnosisFor(category: ComplaintCategory): string {
  const map: Record<ComplaintCategory, string> = {
    'Charging Failure': 'Intermittent contactor fault detected during load test.',
    'Charger Not Working': 'Main power supply relay found tripped due to upstream voltage spike.',
    'App Not Working': 'Backend session token expiry causing app handshake failure.',
    'Connectivity Issue': 'Weak cellular signal at site causing frequent drops.',
    'RFID Issue': 'RFID reader firmware out of sync with backend whitelist.',
    'Display Issue': 'Loose display ribbon cable connection inside enclosure.',
    'Payment Issue': 'Duplicate transaction triggered by payment gateway timeout retry.',
    Overheating: 'Cooling fan found non-operational, restricting airflow.',
    'Installation Issue': 'Earthing resistance above acceptable threshold.',
    'Physical Damage': 'Connector housing cracked, exposing internal wiring.',
    Other: 'Issue reproduced and root cause identified on site.',
  };
  return map[category] ?? map.Other;
}

function actionTakenFor(category: ComplaintCategory): string {
  const map: Record<ComplaintCategory, string> = {
    'Charging Failure': 'Replaced faulty contactor and completed 3 successful test charge cycles.',
    'Charger Not Working': 'Reset main relay and installed surge protection device.',
    'App Not Working': 'Refreshed backend session and cleared cached tokens; verified successful session start.',
    'Connectivity Issue': 'Installed external antenna to improve signal strength.',
    'RFID Issue': 'Updated reader firmware and re-synced whitelist; verified with test card.',
    'Display Issue': 'Reseated ribbon cable and secured connector with clip.',
    'Payment Issue': 'Processed refund for duplicate charge and raised gateway defect report.',
    Overheating: 'Replaced cooling fan and cleaned air intake vents.',
    'Installation Issue': 'Re-did earth pit and verified resistance within limits; commissioning completed.',
    'Physical Damage': 'Replaced connector housing and cable assembly.',
    Other: 'Resolved on site as per standard operating procedure.',
  };
  return map[category] ?? map.Other;
}

export const complaintCopy = { descriptionFor, diagnosisFor, actionTakenFor };
