export type R2Config = {host: string; accessKeyId: string; secretAccessKey: string; bucket: string; region?: string};
export function r2Config(env?: Record<string, string | undefined>): R2Config | null;
export function sign(input: {config: {secretAccessKey: string; region?: string}; method: string; path: string; query?: string; headers: Record<string, string>; payload: string; date: string}): {scope: string; signedHeaders: string; signature: string};
export function putObject(pathname: string, bytes: Uint8Array, contentType: string): Promise<void>;
export function getObject(pathname: string): Promise<{stream: ReadableStream<Uint8Array>; size: number; contentType: string} | null>;
export function getObjectStart(pathname: string, bytes: number): Promise<{stream: ReadableStream<Uint8Array>; size: number; contentType: string} | null>;
export function deleteObjects(pathnames: string | string[]): Promise<void>;
export function presignUpload(pathname: string, options: {contentType: string; size: number; expiresSeconds: number; now?: Date}): {url: string; headers: Record<string, string>};
