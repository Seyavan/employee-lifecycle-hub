import * as oidc from 'openid-client'
import { profiles } from './accounts.ts'
import type { Actor } from './model.ts'

export type Attempt = { state: string; nonce: string; verifier: string }
export interface Identity {
  begin(attempt: Attempt): Promise<string>
  finish(url: URL, attempt: Attempt): Promise<Actor | undefined>
}

// Only subjects provisioned during installation have Hub access. The login
// name is never used as a permission and cannot be supplied by the browser.
export function subjectMap(encoded: string) {
  const parsed = JSON.parse(encoded)
  const ids = new Map<string, Actor>()
  for (const [sub, actor] of Object.entries(parsed)) {
    if (
      !/^[0-9a-f-]{36}$/.test(sub) ||
      typeof actor !== 'string' ||
      !Object.hasOwn(profiles, actor)
    )
      throw Error('Invalid identity mapping')
    ids.set(sub, actor as Actor)
  }
  if (!ids.size) throw Error('Provide at least one mapped account.')
  return ids
}
export function keycloak(
  origin: string,
  secret: string,
  link: Map<string, Actor>,
  transport?: oidc.CustomFetch,
): Identity {
  const issuer = new URL('/auth/realms/surge', origin)
  let cfg: oidc.Configuration | undefined
  async function configuration() {
    if (!cfg)
      cfg = await oidc.discovery(issuer, 'surge', secret, oidc.ClientSecretBasic(secret), {
        timeout: 8,
        execute: [oidc.enableNonRepudiationChecks],
        ...(transport ? { [oidc.customFetch]: transport } : {}),
      })
    return cfg
  }
  return {
    async begin({ state, nonce, verifier }) {
      const config = await configuration()
      return oidc.buildAuthorizationUrl(config, {
        redirect_uri: origin + '/callback',
        scope: 'openid profile',
        response_type: 'code',
        code_challenge_method: 'S256',
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        state,
        nonce,
        prompt: 'login',
      }).href
    },
    async finish(url, { state, nonce, verifier }) {
      const tokens = await oidc.authorizationCodeGrant(await configuration(), url, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: verifier,
        idTokenExpected: true,
      })
      return link.get(tokens.claims()?.sub || '')
    },
  }
}
