import {Truck} from 'lucide-react';
import {isPickup, type ShippingOption} from '@/lib/shipping';

/** Mini Zangraf: o prédio da expedição com a bandeira do Brasil (a bandeira tremula; a nuvem passa). */
function ZangrafMini() {
  return <svg className="zg-ship-mini" viewBox="3 2 39 39" aria-hidden="true">
    <rect width="44" height="44" fill="#bfe0f4"/>
    <g className="zg-ship-cloud"><ellipse cx="11" cy="11" rx="6" ry="3.2" fill="#fff"/><ellipse cx="14.5" cy="9.5" rx="4" ry="3" fill="#fff"/></g>
    <rect x="25.6" y="5" width="1.2" height="15" fill="#3b3b38"/>
    <g className="zg-ship-flag">
      <rect x="26.8" y="5.4" width="11" height="7.4" rx=".6" fill="#3fa34d"/>
      <path d="M32.3 6.4 36.6 9.1 32.3 11.8 28 9.1Z" fill="#fde047"/>
      <circle cx="32.3" cy="9.1" r="1.75" fill="#1e3a8a"/>
    </g>
    <rect x="5" y="19" width="34" height="21" fill="#ebe3d6"/>
    <rect x="4" y="18" width="36" height="2.4" fill="#d9cfbf"/>
    <rect x="8" y="23" width="6" height="5" fill="#8fb4cf"/><rect x="16" y="23" width="6" height="5" fill="#8fb4cf"/>
    <rect x="13" y="30.5" width="18" height="6" rx="1" fill="#fff"/>
    <circle cx="22" cy="33.5" r="2" fill="#1b1b1b"/>
    <rect x="13" y="36.5" width="3.6" height=".9" fill="#e23b2e"/><rect x="16.6" y="36.5" width="3.6" height=".9" fill="#3fa34d"/><rect x="20.2" y="36.5" width="3.6" height=".9" fill="#f2d33b"/><rect x="23.8" y="36.5" width="3.6" height=".9" fill="#3aa0e0"/><rect x="27.4" y="36.5" width="3.6" height=".9" fill="#d63ba3"/>
    <rect x="31" y="27" width="6" height="13" fill="#f2c94c"/><rect x="31" y="27" width="6" height="1.6" fill="#2d2d2a"/>
    <rect x="0" y="40" width="44" height="4" fill="#8fc07a"/>
  </svg>;
}

/** Ícone da opção de frete: marca da transportadora, a mini Zangraf na retirada, ou o caminhão. */
export function ShippingIcon({option}: {option: ShippingOption}) {
  if (isPickup(option)) return <span className="zg-pay-method-icon zg-ship-icon is-zangraf"><ZangrafMini/></span>;
  const carrier = /correios/i.test(option.carrier) ? 'correios' : /jadlog/i.test(option.carrier) ? 'jadlog' : null;
  if (!carrier) return <span className="zg-pay-method-icon"><Truck size={20} aria-hidden="true"/></span>;
  return <span className={'zg-pay-method-icon zg-ship-icon is-' + carrier}>
    <img src={`/frete/${carrier}.jpg`} alt="" width={44} height={44} decoding="async"/>
  </span>;
}

/** Nome da opção. Na retirada, a marca da Zangraf entra no lugar do nome. */
export function ShippingName({option}: {option: ShippingOption}) {
  if (!isPickup(option)) return <strong>{option.service} <small>· {option.carrier}</small></strong>;
  return <strong className="zg-ship-pickup-name">Retirar na
    <img className="zg-logo-day" src="/brand/zangraf-660.png" alt="Zangraf" width={74} height={40} decoding="async"/>
    <img className="zg-logo-night" src="/brand/zangraf-noite-660.png" alt="" width={74} height={40} decoding="async"/>
  </strong>;
}
