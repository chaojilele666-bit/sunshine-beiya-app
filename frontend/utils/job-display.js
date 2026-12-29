// Keep incomplete job labels out of both worker lists without editing the demand.
module.exports = function displayableJob(job) {
  const type = String(job?.serviceType || '').trim();
  return !!type && !/^\d+$/.test(type) && !/^\d{1,3}$/.test(String(job.startTime || '').trim());
};
