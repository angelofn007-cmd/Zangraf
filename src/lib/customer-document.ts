/**
 * Validação do cadastro completo ("login com certificado").
 * Sem dependências de servidor: usado pelo formulário, pela API e pelos testes.
 * Os campos espelham o que a API de produção (SAX) pede em POST /cliente.
 */
export type CustomerKind = 'F' | 'J';
export type CustomerProfileInput = {
  kind: CustomerKind; document: string; name: string; email: string; phone: string;
  cep: string; street: string; number: string; complement: string; district: string; city: string; state: string;
};
export type CustomerProfileField = keyof CustomerProfileInput;
export type CustomerProfileErrors = Partial<Record<CustomerProfileField, string>>;

export const UF_LIST = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;

export const onlyDigits = (value: unknown) => typeof value === 'string' ? value.replace(/\D/g, '') : '';
/** CNPJ em maiúsculas, só letras e números: desde 2026 a Receita emite CNPJ com letras nas 12 primeiras posições. */
export const cleanCnpj = (value: unknown) => typeof value === 'string' ? value.toUpperCase().replace(/[^0-9A-Z]/g, '') : '';

// Cada caractere vale o código ASCII menos 48: 0-9 valem 0-9 e A-Z valem 17-42 (regra do CNPJ alfanumérico).
function checkDigit(digits: string, weights: number[]) {
  const sum = weights.reduce((total, weight, i) => total + (digits.charCodeAt(i) - 48) * weight, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidCpf(value: unknown) {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  // No CPF o resto 10 também vira 0, a mesma regra do "resto < 2" sobre 11 - resto.
  const first = checkDigit(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === Number(d[9]) && second === Number(d[10]);
}

export function isValidCnpj(value: unknown) {
  const d = cleanCnpj(value);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || /^(.)\1{13}$/.test(d)) return false;
  const first = checkDigit(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === Number(d[12]) && second === Number(d[13]);
}

export const isValidCep = (value: unknown) => onlyDigits(value).length === 8;
export const isValidUf = (value: unknown) => typeof value === 'string' && (UF_LIST as readonly string[]).includes(value.toUpperCase());
export const isValidPhone = (value: unknown) => { const d = onlyDigits(value); return d.length >= 10 && d.length <= 13; };
export const isValidEmail = (value: unknown) => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export function formatCpf(value: string) {
  return onlyDigits(value).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
}
export function formatCnpj(value: string) {
  return cleanCnpj(value).slice(0, 14).replace(/^(\w{2})(\w)/, '$1.$2').replace(/^(\w{2})\.(\w{3})(\w)/, '$1.$2.$3').replace(/\.(\w{3})(\w)/, '.$1/$2').replace(/(\w{4})(\w)/, '$1-$2');
}
export const formatDocument = (kind: CustomerKind, value: string) => kind === 'F' ? formatCpf(value) : formatCnpj(value);
export const formatCep = (value: string) => onlyDigits(value).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
export function formatPhone(value: string) {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

const LIMITS: Record<Exclude<CustomerProfileField, 'kind'>, number> = {
  document: 20, name: 100, email: 254, phone: 22, cep: 9, street: 160, number: 20, complement: 80, district: 80, city: 80, state: 2,
};

/** Normaliza qualquer entrada (corpo da API ou formulário) para o formato salvo: textos aparados, CPF e CEP só com dígitos, CNPJ só com letras maiúsculas e dígitos. */
export function normalizeProfile(raw: unknown): CustomerProfileInput {
  const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const text = (key: Exclude<CustomerProfileField, 'kind'>) => typeof data[key] === 'string' ? (data[key] as string).trim().replace(/\s+/g, ' ').slice(0, LIMITS[key]) : '';
  const kind: CustomerKind = data.kind === 'F' ? 'F' : 'J';
  return {
    kind,
    document: kind === 'F' ? onlyDigits(data.document).slice(0, 14) : cleanCnpj(data.document).slice(0, 14),
    name: text('name'), email: text('email').toLowerCase(), phone: formatPhone(text('phone')),
    cep: onlyDigits(data.cep).slice(0, 8), street: text('street'), number: text('number'), complement: text('complement'),
    district: text('district'), city: text('city'), state: text('state').toUpperCase(),
  };
}

/**
 * Confere os campos obrigatórios de cada tipo.
 * Pessoa jurídica: só o CNPJ (a produção busca o resto na Receita); telefone é opcional.
 * Pessoa física: CPF, nome, e-mail, telefone e endereço completo (complemento opcional).
 */
export function validateProfile(input: CustomerProfileInput): CustomerProfileErrors {
  const errors: CustomerProfileErrors = {};
  if (input.kind === 'J') {
    if (!input.document) errors.document = 'Informe o CNPJ da empresa.';
    else if (!isValidCnpj(input.document)) errors.document = 'Este CNPJ não é válido. Confira as letras e os números.';
    if (input.phone && !isValidPhone(input.phone)) errors.phone = 'Informe o telefone com DDD.';
    return errors;
  }
  if (!input.document) errors.document = 'Informe o CPF.';
  else if (!isValidCpf(input.document)) errors.document = 'Este CPF não é válido. Confira os números.';
  if (input.name.length < 3) errors.name = 'Informe seu nome completo.';
  if (!isValidEmail(input.email)) errors.email = 'Informe um e-mail válido.';
  if (!isValidPhone(input.phone)) errors.phone = 'Informe o telefone com DDD.';
  if (!isValidCep(input.cep)) errors.cep = 'O CEP tem 8 números.';
  if (input.street.length < 3) errors.street = 'Informe a rua ou avenida.';
  if (!input.number) errors.number = 'Informe o número (ou "s/n").';
  if (input.district.length < 2) errors.district = 'Informe o bairro.';
  if (input.city.length < 2) errors.city = 'Informe a cidade.';
  if (!isValidUf(input.state)) errors.state = 'Escolha o estado.';
  return errors;
}

export const isProfileComplete = (input: CustomerProfileInput) => Object.keys(validateProfile(input)).length === 0;

/** Corpo de POST /cliente da API de produção (SAX) para este cadastro. */
export function saxClientPayload(input: CustomerProfileInput) {
  if (input.kind === 'J') return {cnpj: input.document, tipo: 'J' as const};
  return {
    cnpj: input.document, tipo: 'F' as const, nome: input.name, email: input.email, telefone: onlyDigits(input.phone),
    endereco: input.street, numero: input.number, complemento: input.complement, bairro: input.district,
    cidade: input.city, estado: input.state, cep: input.cep,
  };
}
