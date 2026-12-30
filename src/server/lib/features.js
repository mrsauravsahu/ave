// Feature flags, read from the environment.
//
// The AI features (chats, AI edits, ready reels, clip categories) are work in
// progress, so they are off unless AVE_AI_FEATURES=1. Subtitles, ingest and the
// moment index are not behind it: they run without a language model.

/** Whether the AI features are on. */
export const aiEnabled = () => /^(1|true|yes|on)$/i.test(process.env.AVE_AI_FEATURES ?? '')

/** Express guard: an AI route answers 404 while the features are off. */
export function requireAi(_req, res, next) {
  if (aiEnabled()) return next()
  res.status(404).json({
    error: 'AI features are off on this server. They are work in progress; set AVE_AI_FEATURES=1 to try them.',
  })
}
