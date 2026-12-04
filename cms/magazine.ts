import { APIError, type CollectionBeforeChangeHook, type CollectionConfig, type FieldHook, type GlobalAfterChangeHook, type GlobalConfig } from 'payload';
import { syncPublicMedia } from './public-media';
import { adminOnly, editorialUser, editorialVersions, notMunicipal, relationID } from './access';
import { auditAfterChange, auditAfterDelete, rememberMainState } from './activity';
import { syncLinkedMedia, syncLinkedMediaAfterDelete, validatePublishedImages } from './media-rights';
import { bodyImageIDs } from './article-images';
import { articleEditor, slugText } from './content-collections';
import { toLexical } from '../lib/rich-text';

// Magazine: reportajes, entrevistas y columnas de la redacción, con aspecto de revista (/magazine). Es una colección
// propia (y no un tipo de noticia) para que nada del periódico (portada, concejos, secciones, boletín, RSS, buscador,
// sitemap) lo recoja sin querer: solo sale donde se pide expresamente y solo con «Magazine activo».
// Mismas firmas (Autores), mismas imágenes (Imágenes, con su comprobación de derechos y el rótulo de IA) y mismo editor
// de texto (con «Imagen», «Galería» y «Vídeo o audio») que las noticias.

export const MAGAZINE_KINDS = [
  { value: 'reportaje', label: 'Reportaje' },
  { value: 'entrevista', label: 'Entrevista' },
  { value: 'columna', label: 'Columna' },
] as const;
export const DEFAULT_MAGAZINE_NAME = 'Magazine';
export const DEFAULT_MAGAZINE_TAGLINE = 'Historias de las Cuencas para leer con tiempo';

const help = (description: string) => ({ admin: { description } });

/** Firma fija de la cuenta (campo «Firma fija» de Usuarios): el id de su autor, o null. */
function lockedAuthor(user: unknown): number | null {
  const u = user as { collection?: string; authorLocked?: boolean | null; author?: unknown } | null | undefined;
  return u?.collection === 'users' && u.authorLocked ? relationID(u.author) : null;
}
const authorRules: CollectionBeforeChangeHook = ({ data, originalDoc, operation, req }) => {
  const locked = lockedAuthor(req.user);
  if (locked === null) return data;
  if (operation === 'create') { data.author = locked; return data; }
  const requested = Object.prototype.hasOwnProperty.call(data, 'author') ? relationID(data.author) : null;
  if (requested !== null && requested !== locked && requested !== relationID(originalDoc?.author)) throw new APIError('Tu cuenta solo puede firmar con su firma.', 403, undefined, true);
  return data;
};
/** Fecha de publicación: la que se ponga a mano (no futura) o, al publicar, la hora de publicación. */
const pieceDates: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const published = (Object.prototype.hasOwnProperty.call(data, 'publishedAt') ? data.publishedAt : originalDoc?.publishedAt) || null;
  if (published && new Date(published).getTime() > Date.now() + 5 * 60 * 1000) throw new APIError('La fecha de publicación no puede ser futura.', 400, undefined, true);
  data.publishedAt = published || ((data._status ?? originalDoc?._status) === 'published' ? new Date().toISOString() : null);
  return data;
};
/** Imágenes de los bloques del texto (para la comprobación de derechos y la copia pública). */
const bodyImages: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  data.bodyImages = bodyImageIDs(Object.prototype.hasOwnProperty.call(data, 'body') ? data.body : originalDoc?.body);
  return data;
};
const validateImages: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  await validatePublishedImages(data, req, originalDoc ?? null);
  return data;
};
const pieceSlug: FieldHook = async ({ value, data, originalDoc, req }) => {
  const base = slugText(String(value || data?.title || originalDoc?.title || '')) || 'pieza';
  let candidate = base;
  for (let n = 2; n < 500; n++) {
    const clash = await req.payload.find({ collection: 'magazine', where: { slug: { equals: candidate } }, limit: 1, depth: 0, overrideAccess: true, req, draft: true });
    if (!clash.docs[0] || clash.docs[0].id === originalDoc?.id) return candidate;
    candidate = `${base}-${n}`;
  }
  return `${base}-${Date.now()}`;
};

const previewURL = (id: unknown) => `${process.env.CMS_SERVER_URL || ''}/vista-previa/magazine/${id ?? ''}`;

export const Magazine: CollectionConfig = {
  slug: 'magazine',
  labels: { singular: 'Pieza del magazine', plural: 'Magazine' },
  versions: { drafts: true },
  // La web lee con su propio acceso; por la API, solo la redacción y la administración (también lo publicado: mientras el
  // magazine está desactivado no debe verse en ningún sitio).
  access: { create: editorialUser, read: editorialUser, readVersions: editorialVersions, update: editorialUser, delete: editorialUser },
  hooks: {
    beforeChange: [pieceDates, authorRules, bodyImages, rememberMainState, validateImages],
    afterChange: [syncLinkedMedia, auditAfterChange],
    afterDelete: [syncLinkedMediaAfterDelete, auditAfterDelete],
  },
  admin: { useAsTitle: 'title', hideAPIURL: true, defaultColumns: ['title', 'kind', '_status', 'publishedAt', 'author'],
    description: 'Reportajes, entrevistas y columnas con aspecto de revista (/magazine). Solo se ven en la web con «Magazine activo» (Globales → Magazine); antes, con «Vista previa».',
    preview: doc => previewURL((doc as { id?: unknown }).id) },
  fields: [
    { name: 'title', label: 'Título', type: 'text', required: true, ...help('El titular. En el magazine sale grande: mejor corto y con fuerza.') },
    { name: 'kind', label: 'Tipo de pieza', type: 'select', required: true, defaultValue: 'reportaje', options: MAGAZINE_KINDS.map(k => ({ ...k })),
      admin: { position: 'sidebar', description: 'Sale como antetítulo: «Reportaje», «Entrevista» o «Columna».' } },
    { name: 'excerpt', label: 'Entradilla', type: 'textarea', required: true, maxLength: 600, ...help('Dos o tres frases que invitan a leer. Sale bajo el título y en la portada del magazine.') },
    { name: 'image', label: 'Foto principal', type: 'upload', relationTo: 'media',
      ...help('Sale a todo el ancho, en grande. Elige una de Imágenes o súbela con «Crear» (con sus derechos). Muy recomendable: el magazine es visual.') },
    { name: 'imageCaption', label: 'Pie de foto', type: 'textarea', maxLength: 300, admin: { condition: data => Boolean(data?.image), description: 'Opcional. Qué se ve y por qué importa. La autoría se añade sola.' } },
    { name: 'body', label: 'Texto', type: 'richText', required: true, editor: articleEditor,
      hooks: { beforeValidate: [({ value }) => toLexical(value) ?? value] },
      ...help('Igual que en las noticias: negrita, cursiva, enlaces, ladillos, citas, listas y, con «+» (o «/»), «Imagen», «Galería» y «Vídeo o audio». En una entrevista, pon las preguntas en negrita.') },
    { name: 'author', label: 'Autor', type: 'relationship', relationTo: 'authors', required: true,
      defaultValue: ({ user }: { user?: { author?: number | { id: number } | null } | null }) => (user?.author && typeof user.author === 'object' ? user.author.id : user?.author) ?? undefined,
      filterOptions: ({ user }) => (lockedAuthor(user) !== null ? { id: { equals: lockedAuthor(user) } } : true),
      admin: { position: 'sidebar', description: 'La firma. Las mismas que en las noticias.' } },
    { name: 'publishedAt', label: 'Fecha de publicación', type: 'date',
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime', displayFormat: 'dd/MM/yyyy HH:mm', timeFormat: 'HH:mm', timeIntervals: 5 },
        description: 'Vacía: se pone sola al publicar. No puede ser futura.' } },
    { name: 'slug', label: 'Dirección (slug)', type: 'text', unique: true, index: true, hooks: { beforeValidate: [pieceSlug] },
      admin: { position: 'sidebar', description: 'Se crea sola a partir del título: /magazine/…' } },
    { name: 'bodyImages', type: 'relationship', relationTo: 'media', hasMany: true, admin: { hidden: true } },
  ],
};

/**
 * Al activar o desactivar el magazine, las fotos de sus piezas publicadas ganan (o pierden, si nada más las usa) su copia
 * pública: mientras está oculto, nada suyo es público.
 */
const syncMagazineImages: GlobalAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (Boolean(doc?.active) === Boolean(previousDoc?.active)) return doc;
  const pieces = await req.payload.find({ collection: 'magazine', where: { _status: { equals: 'published' } }, depth: 0, pagination: false, overrideAccess: true, req });
  const ids = new Set<number>();
  for (const piece of pieces.docs) for (const id of [piece.image, ...(piece.bodyImages ?? [])].map(v => relationID(v as number | { id: number } | null))) if (id !== null) ids.add(id);
  for (const id of [...ids].sort((a, b) => a - b)) await syncPublicMedia(req.payload, id, req);
  return doc;
};

/** Ajustes del magazine: nombre, lema y si está activo (visible al público). Solo la administración. */
export const MagazineSettings: GlobalConfig = {
  slug: 'magazine-settings',
  label: 'Magazine',
  access: { read: notMunicipal, update: adminOnly },
  hooks: { afterChange: [syncMagazineImages] },
  admin: { description: 'Solo la administración. Mientras «Magazine activo» esté desmarcado, el magazine no aparece en la web (menús, portada, buscador ni sitemap) y sus direcciones dan «no encontrada»; la redacción puede ir preparándolo y verlo con «Vista previa».' },
  fields: [
    { name: 'active', label: 'Magazine activo', type: 'checkbox', defaultValue: false,
      admin: { description: 'Márcalo y guarda para abrir el magazine al público (/magazine, enlace en el menú, bloque en la portada, buscador y sitemap). Desmárcalo para ocultarlo otra vez.' } },
    { name: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 60, defaultValue: DEFAULT_MAGAZINE_NAME,
      admin: { description: 'Cómo se llama el magazine en su cabecera, en el menú y en la portada.' } },
    { name: 'tagline', label: 'Lema', type: 'text', maxLength: 120, defaultValue: DEFAULT_MAGAZINE_TAGLINE,
      admin: { description: 'Frase corta bajo el nombre, en la portada del magazine.' } },
  ],
};

export function magazineKindLabel(value: unknown) {
  return MAGAZINE_KINDS.find(k => k.value === value)?.label ?? 'Reportaje';
}
