import worker from '../worker/index.js'

// Só a pasta client é publicada como conteúdo estático. A API roda no servidor.
export default {
  fetch(request) {
    return worker.fetch(request, {
      SUPABASE_URL: process.env.SUPABASE_URL,
      GOPONTO_SITE_URL: process.env.GOPONTO_SITE_URL,
      GOPONTO_API_KEY: process.env.GOPONTO_API_KEY,
      GOPONTO_DB_TOKEN: process.env.GOPONTO_DB_TOKEN,
      GOPONTO_OWNER_EMAIL: process.env.GOPONTO_OWNER_EMAIL,
      requireOwner: true
    })
  }
}
