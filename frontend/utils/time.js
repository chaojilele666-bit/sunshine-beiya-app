// API timestamps carry a zone. Preserve legacy local wall-clock strings.
function formatTime(value) {
  if (value == null || value === '') return '';
  if (typeof value === 'string' && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value;
  const instant = new Date(value).getTime();
  if (!Number.isFinite(instant)) return '';
  return new Date(instant + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
}

function displayRecord(record) {
  return record && Object.assign({}, record, { createdAt: formatTime(record.createdAt) });
}

module.exports = { formatTime, displayRecord };
