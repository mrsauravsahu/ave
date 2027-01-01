const BY = {
  date: (a, b) => a.modifiedAt.localeCompare(b.modifiedAt),
  size: (a, b) => a.size - b.size,
}

/** Orders a clip listing by `?sort=date|size&order=asc|desc`; newest first when neither is given. */
export function sortClips(clips, { sort, order } = {}) {
  const by = Object.hasOwn(BY, sort) ? BY[sort] : BY.date
  const sign = order === 'asc' ? 1 : -1
  return clips.sort((a, b) => sign * by(a, b))
}
