import 'server-only';
import {getDatabase} from './db';
import {isProfileComplete, normalizeProfile, validateProfile, type CustomerKind, type CustomerProfileErrors, type CustomerProfileInput} from '@/lib/customer-document';

/** Cadastro completo do cliente (tabela zangraf_customer_profiles). "Certificado" quando certifiedAt está preenchido. */
export type CustomerProfile = CustomerProfileInput & {
  userId: string; certifiedAt: string | null; saxClientId: number | null; saxSyncedAt: string | null; saxError: string | null;
  createdAt: string; updatedAt: string;
};

export class ProfileValidationError extends Error {
  constructor(public errors: CustomerProfileErrors, message = 'Confira os campos destacados.') { super(message); }
}

const iso = (value: unknown) => value instanceof Date ? value.toISOString() : value ? String(value) : null;
function fromRow(row: Record<string, unknown>): CustomerProfile {
  const text = (key: string) => typeof row[key] === 'string' ? (row[key] as string).trim() : '';
  return {
    userId: String(row.user_id), kind: row.kind === 'F' ? 'F' : 'J', document: text('document'), name: text('name'), email: text('email'),
    phone: text('phone'), cep: text('cep'), street: text('street'), number: text('number'), complement: text('complement'),
    district: text('district'), city: text('city'), state: text('state'),
    certifiedAt: iso(row.certified_at), saxClientId: typeof row.sax_client_id === 'number' ? row.sax_client_id : null,
    saxSyncedAt: iso(row.sax_synced_at), saxError: typeof row.sax_error === 'string' ? row.sax_error : null,
    createdAt: iso(row.created_at) ?? '', updatedAt: iso(row.updated_at) ?? '',
  };
}

export async function getProfile(userId: string): Promise<CustomerProfile | null> {
  const result = await getDatabase().query('SELECT * FROM zangraf_customer_profiles WHERE user_id=$1', [userId]);
  return result.rowCount ? fromRow(result.rows[0]) : null;
}

export async function isCertified(userId: string) {
  const result = await getDatabase().query('SELECT 1 FROM zangraf_customer_profiles WHERE user_id=$1 AND certified_at IS NOT NULL', [userId]);
  return result.rowCount === 1;
}

/**
 * Salva o cadastro. Só aceita dados completos e válidos para o tipo escolhido, e então marca como certificado.
 * Se o documento ou o endereço mudar, a sincronização com a produção é zerada para ser refeita.
 */
export async function saveProfile(userId: string, raw: unknown): Promise<CustomerProfile> {
  const input = normalizeProfile(raw);
  const errors = validateProfile(input);
  if (!isProfileComplete(input)) throw new ProfileValidationError(errors);
  // Pessoa jurídica: a produção busca os demais dados na Receita; guardamos só o que foi informado.
  const p: CustomerProfileInput = input.kind === 'J'
    ? {...input, name: '', email: input.email, cep: '', street: '', number: '', complement: '', district: '', city: '', state: ''}
    : input;
  const nullable = (value: string) => value || null;
  try {
    const db = getDatabase();
    // As colunas sax_* vêm primeiro: no MySQL cada SET já enxerga os valores atualizados antes dele.
    await db.query(
      `INSERT INTO zangraf_customer_profiles(user_id,kind,document,name,email,phone,cep,street,number,complement,district,city,state,certified_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now(3)) AS novo
       ON DUPLICATE KEY UPDATE
        sax_client_id=CASE WHEN zangraf_customer_profiles.kind=novo.kind AND zangraf_customer_profiles.document=novo.document THEN zangraf_customer_profiles.sax_client_id END,
        sax_synced_at=CASE WHEN (zangraf_customer_profiles.kind,zangraf_customer_profiles.document,zangraf_customer_profiles.name,zangraf_customer_profiles.email,zangraf_customer_profiles.phone,zangraf_customer_profiles.cep,zangraf_customer_profiles.street,zangraf_customer_profiles.number,zangraf_customer_profiles.complement,zangraf_customer_profiles.district,zangraf_customer_profiles.city,zangraf_customer_profiles.state)
          <=> (novo.kind,novo.document,novo.name,novo.email,novo.phone,novo.cep,novo.street,novo.number,novo.complement,novo.district,novo.city,novo.state)
          THEN zangraf_customer_profiles.sax_synced_at END,
        sax_error=NULL,
        kind=novo.kind,document=novo.document,name=novo.name,email=novo.email,phone=novo.phone,
        cep=novo.cep,street=novo.street,number=novo.number,complement=novo.complement,district=novo.district,city=novo.city,state=novo.state,
        certified_at=COALESCE(zangraf_customer_profiles.certified_at,novo.certified_at),updated_at=now(3)`,
      [userId, p.kind, p.document, nullable(p.name), nullable(p.email), nullable(p.phone), nullable(p.cep), nullable(p.street), nullable(p.number),
        nullable(p.complement), nullable(p.district), nullable(p.city), nullable(p.state)],
    );
    const result = await db.query('SELECT * FROM zangraf_customer_profiles WHERE user_id=$1', [userId]);
    return fromRow(result.rows[0]);
  } catch (error) {
    if ((error as {code?: string}).code === 'ER_DUP_ENTRY') throw new ProfileValidationError({document: p.kind === 'F' ? 'Este CPF já está cadastrado em outra conta.' : 'Este CNPJ já está cadastrado em outra conta.'}, 'Este documento já está em outra conta. Fale com a Zangraf se precisar de ajuda.');
    throw error;
  }
}

export type ProfileTier = 'primario' | 'certificado' | 'todos';
export type CustomerListEntry = {
  userId: string; name: string; email: string; createdAt: string;
  kind: CustomerKind | null; document: string | null; city: string | null; state: string | null;
  certifiedAt: string | null; saxClientId: number | null; saxError: string | null;
};

/**
 * Lista contas de clientes com o cadastro (para a administração).
 * primario = sem cadastro ou cadastro incompleto; certificado = certified_at preenchido.
 * search procura em nome, e-mail e documento (só dígitos).
 */
export async function listProfiles({tier = 'todos', search = '', limit = 50, offset = 0}: {tier?: ProfileTier; search?: string; limit?: number; offset?: number} = {}) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (tier === 'certificado') where.push('p.certified_at IS NOT NULL');
  if (tier === 'primario') where.push('p.certified_at IS NULL');
  const term = search.trim().slice(0, 100);
  if (term) {
    params.push('%' + term.replace(/[\\%_]/g, c => '\\' + c) + '%');
    const key = term.toUpperCase().replace(/[^0-9A-Z]/g, '');
    const digits = /\d/.test(key) ? key : '';
    const documentClause = digits.length >= 3 ? ` OR p.document LIKE $${params.push('%' + digits + '%')}` : '';
    where.push(`(u.name LIKE $1 OR u.email LIKE $1${documentClause})`);
  }
  const filter = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const safeLimit = Math.min(200, Math.max(1, Math.trunc(limit) || 50));
  const safeOffset = Math.max(0, Math.trunc(offset) || 0);
  const db = getDatabase();
  const [rows, count] = await Promise.all([
    db.query(`SELECT u.id,u.name,u.email,u.createdAt AS created_at,p.kind,p.document,p.city,p.state,p.certified_at,p.sax_client_id,p.sax_error
      FROM \`user\` u LEFT JOIN zangraf_customer_profiles p ON p.user_id=u.id ${filter}
      ORDER BY u.createdAt DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`, params),
    db.query(`SELECT count(*) AS total FROM \`user\` u LEFT JOIN zangraf_customer_profiles p ON p.user_id=u.id ${filter}`, params),
  ]);
  const entries: CustomerListEntry[] = rows.rows.map(row => ({
    userId: String(row.id), name: String(row.name ?? ''), email: String(row.email ?? ''), createdAt: iso(row.created_at) ?? '',
    kind: row.kind === 'F' || row.kind === 'J' ? row.kind : null, document: row.document ?? null, city: row.city ?? null, state: row.state?.trim() ?? null,
    certifiedAt: iso(row.certified_at), saxClientId: typeof row.sax_client_id === 'number' ? row.sax_client_id : null, saxError: row.sax_error ?? null,
  }));
  return {entries, total: count.rows[0].total as number};
}
