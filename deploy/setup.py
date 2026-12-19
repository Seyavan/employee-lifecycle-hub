"""Provision one training realm on a fresh VM, using fictional accounts only."""
import json
import os
import re
import secrets
import sys
from pathlib import Path
from uuid import uuid4

PEOPLE = {
    'hr': 'Kavindi Perera', 'it': 'Ishaan Fernando', 'audit': 'Rayan Cruz',
    'security': 'Nisha Shah', 'M1': 'Dilshan Silva', 'M2': 'Amara Jayasuriya',
    'M4': 'Ruwan Shah', 'E104': 'Maya Perera', 'E105': 'Ravi Kumar', 'unmapped': 'Guest Example'
}

def setup(host):
    if (len(host)>253 or '.' not in host or not re.fullmatch(r'[a-z]{2,63}',host.split('.')[-1])
        or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?',s) for s in host.split('.'))):
        raise SystemExit('Use the DNS name alone, in lower case. Omit https and slashes.')
    here = Path.cwd()
    if not (here/'compose.yaml').is_file():
        raise SystemExit('Run this at the project root on the deployment host.')
    box = here/'.private'
    realm_file = box/'import'/'surge-realm.json'
    env = here/'.env'
    if box.exists() or env.exists():
        if not (env.is_file() and realm_file.is_file() and (box/'accounts.txt').is_file()
                and 'DOMAIN='+host in env.read_text().splitlines()):
            raise SystemExit('Existing credentials or hostname do not match. No files changed. Restore the original deployment folder.')
        print('Keeping the existing realm and passwords.')
        return

    os.umask(0o077)
    box.mkdir(mode=0o700)
    realm_file.parent.mkdir()
    realm_file.parent.chmod(0o755)
    origin = 'https://'+host
    keys = {k:secrets.token_hex(32) for k in ('OIDC_SECRET','PG_OWNER','HUB_DB_PASSWORD','KC_DB_PASSWORD')}
    realm = {
        'realm':'surge', 'loginTheme':'surge', 'displayName':'Surge Lifecycle Hub', 'displayNameHtml':'Lifecycle Hub', 'enabled':True, 'sslRequired':'all',
        'registrationAllowed':False, 'editUsernameAllowed':False, 'loginWithEmailAllowed':False,
        'resetPasswordAllowed':False, 'rememberMe':False, 'bruteForceProtected':True,
        'failureFactor':8, 'ssoSessionIdleTimeout':1800, 'ssoSessionMaxLifespan':3600,
        'clients':[{
            'clientId':'surge', 'name':'Surge Lifecycle Hub', 'protocol':'openid-connect',
            'enabled':True, 'secret':keys['OIDC_SECRET'], 'clientAuthenticatorType':'client-secret',
            'fullScopeAllowed':False, 'publicClient':False, 'standardFlowEnabled':True, 'implicitFlowEnabled':False,
            'directAccessGrantsEnabled':False,'serviceAccountsEnabled':False,
            'redirectUris':[origin+'/callback'], 'webOrigins':[origin],
            'attributes':{'pkce.code.challenge.method':'S256'}
        }], 'users':[]
    }
    subjects = {}
    accounts = ['Fictional accounts for '+origin, '', 'Username\tPassword\tName']
    for actor, name in PEOPLE.items():
        username=actor.lower()
        uid=str(uuid4())
        secret=secrets.token_urlsafe(18)
        if actor!='unmapped':
            subjects[uid]=actor
        first,last=name.split(' ')
        realm['users'].append({
            'id':uid, 'username':username, 'enabled':True, 'email':username+'@example.test',
            'emailVerified':True, 'firstName':first, 'lastName':last, 'requiredActions':[],
            'credentials':[{'type':'password','value':secret,'temporary':False}]
        })
        accounts.append('\t'.join((username,secret,name)))
    (box/'accounts.txt').write_text('\n'.join(accounts)+'\n')
    realm_file.write_text(json.dumps(realm))
    # The import directory is mounted read-only into Keycloak. The host parent is mode 0700.
    realm_file.chmod(0o444)
    env.write_text('DOMAIN='+host+'\n'+''.join(k+'='+v+'\n' for k,v in keys.items())+
                   "HUB_SUBJECTS='"+json.dumps(subjects,separators=(',',':'))+"'\n")
    print('Created the fictional accounts and secrets on this machine only.')

if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('Provide the public DNS name.')
    setup(sys.argv[1])
