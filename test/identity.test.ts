import { test } from 'node:test'
import { generateKeyPairSync, sign, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { keycloak, subjectMap } from '../src/identity.ts'

const origin = 'https://hub.example.test'
const issuer = origin + '/auth/realms/surge'
const subject = 'e65d8913-d8a3-4308-8f0a-ecca3da1a14c'
const encoded = (s: unknown) => Buffer.from(JSON.stringify(s)).toString('base64url')
test('OIDC discovery, callback, S256, secret, state, nonce and immutable subject mapping', async () => {
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const attempt = { state: 'a'.repeat(64), nonce: 'b'.repeat(64), verifier: 'x'.repeat(64) }
  let corrupt = false
  const actors = subjectMap(JSON.stringify({ [subject]: 'E104' }))
  const oidc = keycloak(origin, 'training-only-secret', actors, async (url, options) => {
    if (url === issuer + '/.well-known/openid-configuration') {
      return Response.json({
        issuer,
        authorization_endpoint: issuer + '/auth',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/keys',
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
      })
    }
    if (url === issuer + '/keys')
      return Response.json({
        keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'one', alg: 'RS256' }],
      })
    assert.equal(url, issuer + '/token')
    const params = new URLSearchParams(String(options.body))
    assert.equal(params.get('redirect_uri'), origin + '/callback')
    assert.equal(params.get('code_verifier'), attempt.verifier)
    assert.equal(
      new Headers(options.headers).get('authorization'),
      'Basic ' + Buffer.from('surge:training%2Donly%2Dsecret').toString('base64'),
    )
    const iat = Math.floor(Date.now() / 1000)
    const message =
      encoded({ kid: 'one', alg: 'RS256' }) +
      '.' +
      encoded({
        iat,
        exp: iat + 60,
        iss: issuer,
        sub: subject,
        aud: 'surge',
        nonce: attempt.nonce,
        preferred_username: 'it',
      })
    const signature = sign('sha256', Buffer.from(message), key.privateKey)
    if (corrupt) signature[0] ^= 1
    const jwt = message + '.' + signature.toString('base64url')
    return Response.json({
      access_token: 'example',
      token_type: 'Bearer',
      expires_in: 60,
      id_token: jwt,
    })
  })
  const login = new URL(await oidc.begin(attempt))
  assert.equal(login.origin + login.pathname, issuer + '/auth')
  assert.equal(login.searchParams.get('state'), attempt.state)
  assert.equal(login.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(
    login.searchParams.get('code_challenge'),
    createHash('sha256').update(attempt.verifier).digest('base64url'),
  )
  const callback = new URL(origin + '/callback?state=' + attempt.state + '&code=demo')
  assert.equal(await oidc.finish(callback, attempt), 'E104')
  await assert.rejects(oidc.finish(callback, { ...attempt, state: 'wrong' }))
  await assert.rejects(oidc.finish(callback, { ...attempt, nonce: 'wrong' }))
  corrupt = true
  await assert.rejects(oidc.finish(callback, attempt))
})
