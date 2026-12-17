const { createHash } = require('crypto');

function requestError(message, status) {
  return Object.assign(new Error(message), { status, safe: true });
}

async function reserve(client, accountId, operation, key, payload) {
  if (key === undefined || key === null) return null;
  if (typeof key !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) {
    throw requestError('提交编号无效，请重新打开表单', 400);
  }
  const canonical = JSON.stringify(payload, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, value[name]]))
      : value);
  const fingerprint = createHash('sha256').update(canonical).digest('hex');
  const params = [accountId, operation, key];
  const inserted = await client.query(
    `INSERT INTO write_request_keys(account_id, operation, request_key, fingerprint)
     VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [...params, fingerprint]);
  if (inserted.rowCount) return { params, resultId: null };
  const { rows: [existing] } = await client.query(
    'SELECT fingerprint, result_id FROM write_request_keys WHERE account_id=$1 AND operation=$2 AND request_key=$3',
    params);
  if (!existing || existing.fingerprint !== fingerprint || existing.result_id === null) {
    throw requestError('提交编号已用于其他内容，请核对记录', 409);
  }
  return { params, resultId: existing.result_id };
}

async function complete(client, reservation, id) {
  if (!reservation) return;
  await client.query(
    'UPDATE write_request_keys SET result_id=$4 WHERE account_id=$1 AND operation=$2 AND request_key=$3',
    [...reservation.params, id]);
}

module.exports = { reserve, complete, requestError };
