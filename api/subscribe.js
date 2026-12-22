// POST /api/subscribe  { email: string }
// Adds the address to the Beehiiv publication. The double opt-in behaviour is
// whatever the publication is configured for; the response reports the resulting
// subscription status so the client can tell the user what happens next.

const BEEHIIV_API = 'https://api.beehiiv.com/v2/publications'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function readEmail(body) {
  if (!body) return ''
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      return ''
    }
  }
  return typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const apiKey = process.env.BEEHIIV_API_KEY
  const publicationId = process.env.BEEHIIV_PUBLICATION_ID
  if (!apiKey || !publicationId) {
    console.error('subscribe: BEEHIIV_API_KEY or BEEHIIV_PUBLICATION_ID is not set')
    return res.status(500).json({ error: 'Subscription service is not configured.' })
  }

  const email = readEmail(req.body)
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }

  try {
    const upstream = await fetch(`${BEEHIIV_API}/${publicationId}/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        reactivate_existing: false,
        send_welcome_email: true,
        utm_source: 'newsletter-site',
        referring_site: req.headers.origin || undefined,
      }),
    })

    const payload = await upstream.json().catch(() => ({}))
    const data = payload && payload.data ? payload.data : null

    if (!upstream.ok) {
      const upstreamMessage =
        (payload && payload.errors && payload.errors[0] && payload.errors[0].message) ||
        (payload && payload.message) ||
        ''
      console.error('subscribe: beehiiv rejected', upstream.status, JSON.stringify(payload))

      if (upstream.status === 409 || /already|exist/i.test(upstreamMessage)) {
        return res.status(409).json({ error: 'That email is already on the list.' })
      }
      return res.status(502).json({ error: 'Could not add you to the list. Please try again.' })
    }

    return res.status(200).json({
      ok: true,
      status: (data && data.status) || 'pending',
    })
  } catch (err) {
    console.error('subscribe: request to beehiiv failed', err)
    return res.status(502).json({ error: 'Could not reach the subscription service.' })
  }
}
