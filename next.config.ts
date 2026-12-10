import type {NextConfig} from 'next';
import {networkInterfaces} from 'node:os';

/** Endereços deste computador na rede (Wi-Fi/cabo): com scripts/start-local.sh --celular, o site local abre no celular. */
const LAN_ADDRESSES = Object.values(networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a!.address);

/** Arquivos de public/ que não mudam de conteúdo sem mudar de nome. Ao trocar um deles, use um nome novo. */
const IMMUTABLE_FOLDERS = ['fonts', 'vendor', 'sounds', 'textures'];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Só vale no modo de desenvolvimento (next dev); o site publicado ignora.
  // 127.0.0.1 entra na lista porque, iniciado para o celular (--hostname 0.0.0.0), o Next só libera o localhost.
  allowedDevOrigins: ['127.0.0.1', ...LAN_ADDRESSES],
  // AVIF quando o navegador aceita (fotos menores que em WebP); WebP para os demais.
  images: {formats: ['image/avif', 'image/webp']},
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {key: 'X-Content-Type-Options', value: 'nosniff'},
          {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
          {key: 'X-Frame-Options', value: 'SAMEORIGIN'},
          {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()'},
          // Só HTTPS por 2 anos depois da primeira visita segura (o navegador ignora este cabeçalho em http e no localhost).
          {key: 'Strict-Transport-Security', value: 'max-age=63072000'},
          // Política que não mexe em scripts nem estilos (o diagramador continua igual): bloqueia o site dentro de
          // iframes de terceiros (clickjacking), plugins, troca do endereço-base e formulários que enviem para fora.
          {key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com"},
          {key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups'},
          {key: 'X-Permitted-Cross-Domain-Policies', value: 'none'},
        ],
      },
      {
        // Página de pagamento: a confirmação do banco no débito (3DS) envia formulários para o site do banco
        // emissor, que muda de banco para banco. Só aqui o envio de formulários para fora (https) é liberado.
        source: '/minha-conta/pedidos/:id/pagar',
        headers: [{key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https:"}],
      },
      ...IMMUTABLE_FOLDERS.map(folder => ({
        source: `/${folder}/:path*`,
        headers: [{key: 'Cache-Control', value: 'public, max-age=31536000, immutable'}],
      })),
    ];
  },
};

export default nextConfig;
