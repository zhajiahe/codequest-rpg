// Only the local game server is reachable in the no-model browser context.
// Block service workers as well; Playwright routing does not see their requests.
export async function guardLocalNetwork(context, gameUrl, blocked) {
  const origin = new URL(gameUrl).origin
  const socketOrigin = origin.replace(/^http/, 'ws')
  await context.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin) return route.continue()
    blocked.add(`${request.resourceType()} ${url.origin}`)
    return route.abort('blockedbyclient')
  })
  await context.routeWebSocket(
    (url) => url.origin !== socketOrigin,
    (socket) => {
      blocked.add(`websocket ${new URL(socket.url()).origin}`)
      return socket.close({ code: 1008, reason: 'Local game only' })
    }
  )
}
