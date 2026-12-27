import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadEnv} from 'vite';

const env = loadEnv('production', process.cwd(), '');
const secrets = Object.entries(env)
  .filter(([key,value])=>value.length>=16 && /^(?:VITE_)?(?:(?:OPENAI|GEMINI|GNEWS|NEWSAPI|NEWSDATA|GUARDIAN)_API_KEY|SUPABASE_SERVICE_ROLE_KEY|VAPID_PRIVATE_KEY|CRON_SECRET|NOTIFICATION_SIGNING_SECRET)$/.test(key))
  .map(([,value])=>value);
const privateKey = /sk-proj-[\w-]{30,}|sb_secret_[\w-]{16,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
const paths = readdirSync('dist',{recursive:true,withFileTypes:true});
if(!readFileSync('dist/index.html','utf8').includes('type="module"'))throw Error('Missing application entry point');
for(const file of paths){
  if(file.isSymbolicLink() || /^\.env(?:\.|$)|\.(?:key|pem)$/i.test(file.name))throw Error('Unexpected file in dist');
  if(!file.isFile())continue;
  const data=readFileSync(join(file.parentPath,file.name));
  if(secrets.some(secret=>data.includes(secret)) || privateKey.test(data.toString('latin1')))throw Error('Potential private key in build output. Refusing publication.');
}
const commit=process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;
if(commit && /^[a-f0-9]{40}$/.test(commit))writeFileSync('dist/revision.json',JSON.stringify({commit}));
console.log('Build entry and private-key checks passed');
