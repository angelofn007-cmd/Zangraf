import '@/components/legal.css';
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
export const metadata = {title: 'Licenças de código aberto'};
export const dynamic = 'force-static';
const PACKAGES = ['@vercel/blob', 'basic-ftp', 'better-auth', 'lucide-react', 'mysql2', 'next', 'pg', 'react', 'react-dom', 'server-only', 'sharp'];
export default async function Page() {
  const manifest = JSON.parse(await readFile(path.join(process.cwd(), 'package.json'), 'utf8')) as {dependencies: Record<string, string>};
  const fonts = (await readdir(path.join(process.cwd(), 'public/fonts'))).filter(name => name.endsWith('-LICENSE.txt')).sort();
  return <article className="section zg-legal"><h1>Licenças de código aberto</h1><p>O site usa estes projetos. As licenças completas acompanham cada pacote.</p>
    <ul>{PACKAGES.filter(name => manifest.dependencies[name]).map(name => <li key={name}><a href={'https://www.npmjs.com/package/' + name} rel="noopener noreferrer">{name}</a></li>)}</ul>
    <h2>Fontes e ícones</h2><ul>{fonts.map(name => <li key={name}><a href={'/fonts/' + name}>{name.replace('-LICENSE.txt', '').replace(/-/g, ' ')}</a></li>)}</ul>
    <h2>Outros</h2><ul><li><a href="/sounds/CREDITOS.txt">Créditos dos sons</a></li><li><a href="/vendor/mediapipe/README.md">MediaPipe (Apache-2.0, modificado pela Zangraf)</a></li></ul></article>;
}
