/**
 * A pretend OCPP 1.6J charger, for testing the Charger Management page without real hardware.
 *
 *   node scripts/ocpp-sim.js <chargerId> [serverUrl]
 *
 * <chargerId> must be a charger registered in the CRM. serverUrl defaults to ws://localhost:4000/ocpp.
 * Set OCPP_PASSWORD in the environment if the server requires one. Ctrl + C disconnects.
 */
const { RPCClient } = require('ocpp-rpc');

const id = process.argv[2];
const endpoint = process.argv[3] || 'ws://localhost:4000/ocpp';
if (!id) {
  console.error('Usage: node scripts/ocpp-sim.js <chargerId> [serverUrl]');
  process.exit(1);
}

const cli = new RPCClient({
  endpoint,
  identity: id,
  protocols: ['ocpp1.6'],
  strictMode: true,
  password: process.env.OCPP_PASSWORD || undefined,
});

let connectorStatus = 'Available';
let transactionId = null;
const status = (s) => {
  connectorStatus = s;
  return cli.call('StatusNotification', { connectorId: 1, errorCode: 'NoError', status: s });
};

cli.handle('Reset', ({ params }) => {
  console.log('← Reset', params);
  return { status: 'Accepted' };
});
cli.handle('UnlockConnector', ({ params }) => {
  console.log('← UnlockConnector', params);
  return { status: 'Unlocked' };
});
cli.handle('ChangeAvailability', ({ params }) => {
  console.log('← ChangeAvailability', params);
  setTimeout(() => status(params.type === 'Inoperative' ? 'Unavailable' : 'Available'), 300);
  return { status: 'Accepted' };
});
cli.handle('TriggerMessage', ({ params }) => {
  console.log('← TriggerMessage', params);
  setTimeout(() => {
    if (params.requestedMessage === 'StatusNotification') status(connectorStatus);
    if (params.requestedMessage === 'Heartbeat') cli.call('Heartbeat', {});
  }, 300);
  return { status: 'Accepted' };
});
cli.handle('GetConfiguration', ({ params }) => {
  console.log('← GetConfiguration', params);
  const reply = {
    configurationKey: [
      { key: 'HeartbeatInterval', readonly: false, value: '60' },
      { key: 'NumberOfConnectors', readonly: true, value: '1' },
    ],
  };
  console.log('→ replied with', JSON.stringify(reply.configurationKey));
  return reply;
});
cli.handle('ChangeConfiguration', ({ params }) => {
  console.log('← ChangeConfiguration', params);
  return { status: 'Accepted' };
});
cli.handle('RemoteStartTransaction', ({ params }) => {
  console.log('← RemoteStartTransaction', params);
  setTimeout(async () => {
    const r = await cli.call('StartTransaction', {
      connectorId: params.connectorId || 1,
      idTag: params.idTag,
      meterStart: 0,
      timestamp: new Date().toISOString(),
    });
    transactionId = r.transactionId;
    await status('Charging');
    console.log('  charging, transaction', transactionId);
  }, 300);
  return { status: 'Accepted' };
});
cli.handle('RemoteStopTransaction', ({ params }) => {
  console.log('← RemoteStopTransaction', params);
  setTimeout(async () => {
    await cli.call('StopTransaction', {
      transactionId: params.transactionId,
      meterStop: 5000,
      timestamp: new Date().toISOString(),
      reason: 'Remote',
    });
    transactionId = null;
    await status('Available');
  }, 300);
  return { status: 'Accepted' };
});

cli.on('close', () => {
  console.log('Disconnected');
  process.exit(0);
});

(async () => {
  try {
    await cli.connect();
  } catch (e) {
    console.error('Could not connect:', e.message);
    process.exit(1);
  }
  const boot = await cli.call('BootNotification', {
    chargePointVendor: 'Simulator',
    chargePointModel: 'Sim-1',
    firmwareVersion: 'v1.0.0',
  });
  console.log('→ BootNotification', boot);
  await status('Available');
  setInterval(() => cli.call('Heartbeat', {}).catch(() => {}), 30000);
  console.log(`Simulator connected as ${id} to ${endpoint} (Ctrl + C to stop)`);
})();

process.on('SIGINT', () => cli.close({ force: true }));
