// An incomplete or old feed cannot establish that an apartment is available.
export function usableAvailability(data, id, now = Date.now()) {
  const generated = Date.parse(data?.generated);
  const apartment = data?.apartments?.[id];
  if (!Number.isFinite(generated) || now - generated > 48 * 60 * 60 * 1000 || generated > now + 5 * 60 * 1000) return null;
  if (!apartment || apartment.feedsFailed !== 0 || !(apartment.totalFeeds > 0) || !Array.isArray(apartment.bookedDates)) return null;
  return apartment;
}
