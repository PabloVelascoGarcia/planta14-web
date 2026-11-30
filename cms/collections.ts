import { APIError, type CollectionConfig } from 'payload';
import { adminOnly, editorialUser, municipalSpaceOf, ownUserOrAdmin, relationID, shownToAdmin } from './access';
import { auditAfterChange, auditAfterDelete } from './activity';
import { readMedia } from './media-rights';
import { countPublishedUses, publicURL, syncPublicMedia } from './public-media';
import { withPublicMediaLock } from './public-media-lock';
import { loteField } from './lote';
import { fromBridge } from '../lib/panel-bridge';
import { forgotPasswordOptions, MIN_PASSWORD_LENGTH } from './password-reset';

/** Text stored with each municipal upload (versioned so the evidence says what was declared). */
export const municipalRightsStatement = (municipality: string) =>
  `v1 · ${municipality} declara que tiene los derechos necesarios para publicar esta imagen en Planta 14 y que el autor o crédito indicado es correcto.`;

export const Users: CollectionConfig = {
  slug: 'users',
  auth: { cookies: { secure: process.env.NODE_ENV === 'production', sameSite: 'Lax' }, maxLoginAttempts: 5, lockTime: 10 * 60 * 1000,
    // Correo propio de Planta 14; a las cuentas municipales las lleva a su panel, no a /cms (cms/password-reset.ts).
    forgotPassword: forgotPasswordOptions },
  admin: { useAsTitle: 'email' },
  // Municipal accounts use /[municipality]/panel, never the /cms administration.
  access: { admin: editorialUser, create: adminOnly, read: ownUserOrAdmin, update: adminOnly, delete: adminOnly },
  hooks: {
    // Una cuenta municipal solo inicia sesión desde el panel de su concejo («Entrar», que usa la API local del servidor, o
    // restablecer la contraseña por el puente del panel); nunca en /cms ni por la API REST de Payload.
    // Este hook solo se ejecuta con la contraseña ya comprobada: a quien no la sabe no se le dice que la cuenta es municipal.
    beforeLogin: [async ({ req, user }) => {
      if ((user as { role?: string }).role === 'municipal' && req.payloadAPI !== 'local' && req.context?.panelLogin !== true && !fromBridge(req.headers)) {
        const spaceID = relationID((user as { municipalSpace?: unknown }).municipalSpace);
        const space = spaceID ? await req.payload.findByID({ collection: 'municipal-spaces', id: spaceID, depth: 0, overrideAccess: true, req }).catch(() => null) : null;
        const panel = space?.legacyID ? ` Entra en tu panel: /${space.legacyID}/panel` : '';
        throw new APIError(`Las cuentas municipales entran por el panel de su concejo.${panel}`, 403, undefined, true);
      }
      return user;
    }],
    beforeOperation: [({ operation, req, args }) => {
      if (operation === 'create' && !adminOnly({ req }) && req.context.cmsBootstrap !== true) {
        throw new APIError('Crea el primer administrador mediante cms:bootstrap', 403);
      }
      // Contraseñas de al menos 12 caracteres en todas las cuentas (redacción, municipales y administración), al
      // crearlas, al cambiarlas y al restablecerlas con el enlace del correo. Lo exige el servidor, no solo el formulario.
      const password = (args as { data?: { password?: unknown } }).data?.password;
      if (['create', 'update', 'resetPassword'].includes(operation) && password !== undefined && password !== null && password !== '' && String(password).length < MIN_PASSWORD_LENGTH) {
        throw new APIError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`, 400, undefined, true);
      }
      return args;
    }],
    beforeChange: [({ data, originalDoc }) => {
      const next = { ...originalDoc, ...data };
      const space = relationID(next.municipalSpace);
      if (next.role === 'municipal' && space === null) throw new APIError('Una cuenta municipal debe estar vinculada a un espacio municipal', 400);
      if (next.role !== 'municipal' && space !== null) throw new APIError('Solo las cuentas municipales se vinculan a un espacio municipal', 400);
      // Cambiar el rol o el espacio de una cuenta cierra todas sus sesiones (también las del panel municipal).
      if (originalDoc && (next.role !== originalDoc.role || space !== relationID(originalDoc.municipalSpace))) data.sessions = [];
      return data;
    }],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'role', type: 'select', required: true, defaultValue: 'editor', options: ['admin', 'editor', 'municipal'], access: { create: adminOnly, update: adminOnly } },
    // Firma que se pone por defecto en sus noticias.
    { name: 'author', label: 'Firma (autor vinculado)', type: 'relationship', relationTo: 'authors',
      admin: { condition: (data) => data?.role !== 'municipal', description: 'Autor que se pondrá por defecto en las noticias de esta cuenta.' },
      access: { create: adminOnly, update: adminOnly } },
    // Firma fija (p. ej. «El Director» para las cuentas de la dirección): solo puede firmar con su firma vinculada.
    { name: 'authorLocked', label: 'Firma fija', type: 'checkbox', defaultValue: false,
      admin: { condition: (data) => data?.role !== 'municipal', description: 'Marcada: la cuenta solo puede firmar con su firma vinculada (viene puesta y es la única que puede elegir).' },
      access: { create: adminOnly, update: adminOnly } },
    { name: 'municipalSpace', label: 'Espacio municipal', type: 'relationship', relationTo: 'municipal-spaces', index: true,
      admin: { condition: (data) => data?.role === 'municipal', description: 'Obligatorio para cuentas municipales; prohibido para las demás.' },
      access: { create: adminOnly, update: adminOnly } },
    // Preferencias de la redacción (perfil del CMS, «Avisos y resumen»): se cambian con el formulario de abajo, que usa un
    // endpoint propio, porque la redacción no puede editar el resto de su cuenta.
    { name: 'dailyDigest', label: 'Recibir el resumen diario (8:00)', type: 'checkbox', defaultValue: true,
      admin: { hidden: true }, access: { create: adminOnly, update: adminOnly } },
    { name: 'awayUntil', label: 'Fuera hasta (incluido)', type: 'text', admin: { hidden: true }, access: { create: adminOnly, update: adminOnly },
      validate: (value: unknown) => !value || /^\d{4}-\d{2}-\d{2}$/.test(String(value)) || 'Fecha AAAA-MM-DD' },
    { name: 'newsroomPreferences', type: 'ui', admin: { condition: (data) => data?.role !== 'municipal', components: { Field: '/components/cms-notify-toggle#CmsNotifyToggle' } } },
  ],
  endpoints: [{
    // POST /api/cms/users/:id/preferencias { dailyDigest?: boolean, awayUntil?: 'AAAA-MM-DD' | null }:
    // cada periodista, las suyas; la administración, las de cualquiera.
    path: '/:id/preferencias', method: 'post',
    handler: async (req) => {
      const id = Number(req.routeParams?.id);
      if (!editorialUser({ req }) || !Number.isInteger(id)) return Response.json({ error: 'Solo la redacción' }, { status: 403 });
      if (!adminOnly({ req }) && req.user?.id !== id) return Response.json({ error: 'Solo puedes cambiar tus propias preferencias' }, { status: 403 });
      const body = await req.json?.().catch(() => null) as { dailyDigest?: unknown; awayUntil?: unknown } | null;
      const data: { dailyDigest?: boolean; awayUntil?: string | null } = {};
      if (body && 'dailyDigest' in body) {
        if (typeof body.dailyDigest !== 'boolean') return Response.json({ error: 'Valor no válido' }, { status: 400 });
        data.dailyDigest = body.dailyDigest;
      }
      if (body && 'awayUntil' in body) {
        if (body.awayUntil !== null && body.awayUntil !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.awayUntil))) return Response.json({ error: 'Fecha no válida' }, { status: 400 });
        data.awayUntil = body.awayUntil ? String(body.awayUntil) : null;
      }
      if (!Object.keys(data).length) return Response.json({ error: 'Nada que cambiar' }, { status: 400 });
      const user = await req.payload.update({ collection: 'users', id, overrideAccess: true, req, data });
      return Response.json({ ok: true, dailyDigest: user.dailyDigest !== false, awayUntil: user.awayUntil ?? null });
    },
  }],
};

/** Tipos de imagen. Un cartel es cartel, lo haya hecho quien lo haya hecho (a mano o con IA): no lleva rótulo de IA. */
export const KIND_LABEL: Record<string, string> = { foto: 'Fotografía', grafico: 'Cartel o gráfico', ia: 'Ilustración generada con IA' };

export const Media: CollectionConfig = {
  slug: 'media',
  // Biblioteca de imágenes (también archivo de fotos propias): búsqueda por texto alternativo, crédito y titular; filtros
  // rápidos por tipo de imagen, tipo de derechos y «sin usar»; las más recientes primero.
  defaultSort: '-createdAt',
  admin: { listSearchableFields: ['alt', 'credit', 'rightsHolder'], defaultColumns: ['filename', 'alt', 'imageKind', 'rightsType', 'credit', 'createdAt'],
    description: 'Busca por texto alternativo, autoría o crédito y titular de los derechos.',
    components: { beforeListTable: ['/components/cms-media-filters#MediaFilters'] } },
  access: {
    create: ({ req }) => editorialUser({ req }) || municipalSpaceOf(req) !== null,
    read: readMedia,
    update: ({ req }) => editorialUser({ req }) || (municipalSpaceOf(req) !== null ? { uploadedBySpace: { equals: municipalSpaceOf(req) } } : false),
    delete: ({ req }) => editorialUser({ req }) || (municipalSpaceOf(req) !== null ? { uploadedBySpace: { equals: municipalSpaceOf(req) } } : false),
  },
  hooks: {
    beforeOperation: [async ({ operation, args, req }) => {
      const id = (args as { id?: number | string }).id;
      if ((operation === 'update' || operation === 'delete') && id != null) {
        await withPublicMediaLock(req.payload, Number(id), req, async () => undefined);
      }
      // Never let a municipal upload choose a storage namespace (e.g. a public prefix).
      const data = (args as { data?: { prefix?: unknown } }).data;
      if (operation === 'create' && municipalSpaceOf(req) !== null && data?.prefix) throw new APIError('El destino de almacenamiento lo fija el servidor', 403);
      return args;
    }],
    beforeChange: [async ({ data, originalDoc, operation, req }) => {
      if (operation === 'update') await withPublicMediaLock(req.payload, originalDoc.id, req, async () => undefined);
      const space = municipalSpaceOf(req);
      const declaration = data.rightsDeclaration as { declared?: unknown } | undefined;
      // The declaration is only ever written here, from the session: never accepted as client data.
      delete data.rightsDeclaration;
      if (space !== null) {
        // A municipality uploads images under its own rights.
        const owner = await req.payload.findByID({ collection: 'municipal-spaces', id: space, depth: 0, overrideAccess: true, req });
        // The municipality is the rights holder of what it uploads: always institutional and publishable.
        Object.assign(data, { uploadedBySpace: space, rightsHolder: owner.name, rightsType: 'institucional', rightsScope: 'publicable' });
        const credit = typeof data.credit === 'string' ? data.credit.trim() : originalDoc?.credit;
        if (!credit) throw new APIError('Indica el autor o crédito de la imagen', 400);
        if (typeof data.credit === 'string') data.credit = credit;
        // New file (upload or replacement): explicit rights declaration by the municipal account.
        if (operation === 'create' || req.file) {
          if (declaration?.declared !== true) throw new APIError('Marca la declaración de derechos sobre la imagen para poder subirla', 400);
          data.rightsDeclaration = { declared: true, statement: municipalRightsStatement(owner.name), declaredBy: req.user!.id, declaredAt: new Date().toISOString() };
        }
      }
      // Declaración de la administración al subir desde el servidor (p. ej. la carga de ensayo citando la fuente de
      // Commons). Solo llega por el contexto de la API local, nunca como dato del cliente.
      const adminDeclaration = req.context.adminRightsDeclaration as { statement?: string } | undefined;
      // Redacción (también desde «Crear nuevo» en una noticia): la casilla de declaración hace la foto publicable.
      const confirmed = data.rightsConfirm === true;
      delete data.rightsConfirm;
      if (space === null && !adminDeclaration?.statement && editorialUser({ req }) && (operation === 'create' || req.file)) {
        if (confirmed) {
          const who = req.user as { id: number; name?: string; email?: string };
          data.rightsScope = 'publicable';
          data.rightsDeclaration = { declared: true, declaredBy: who.id, declaredAt: new Date().toISOString(),
            statement: `v1 · ${who.name || who.email} (Planta 14) declara que Planta 14 tiene derecho a publicar esta imagen (propia, cedida o con una licencia que lo permite) y que la autoría indicada es correcta.` };
        } else if ((data.rightsScope ?? originalDoc?.rightsScope ?? 'demo') === 'publicable') {
          throw new APIError('Para que la foto se pueda publicar, marca la declaración de derechos', 400);
        }
      }
      // Cartel enviado con «Envía tu fiesta»: declaración de quien lo envía. Solo llega por el contexto de la API local
      // (acción del servidor del formulario), nunca como dato del cliente.
      const submissionDeclaration = req.context.submissionRightsDeclaration as { statement?: string } | undefined;
      if (space === null && !req.user && submissionDeclaration?.statement && operation === 'create') {
        data.rightsScope = 'publicable';
        data.rightsDeclaration = { declared: true, statement: submissionDeclaration.statement, declaredBy: null, declaredAt: new Date().toISOString() };
      }
      if (space === null && adminDeclaration?.statement && (operation === 'create' || req.file)) {
        if (req.user?.collection !== 'users' || req.user.role !== 'admin') throw new APIError('Solo la administración puede declarar los derechos de esta imagen', 403);
        data.rightsDeclaration = { declared: true, statement: adminDeclaration.statement, declaredBy: req.user.id, declaredAt: new Date().toISOString() };
      }
      // «Ilustración generada con IA»: la redacción no puede quitarle ese tipo (el rótulo no se puede quitar). Solo la
      // administración puede cambiarlo (p. ej. un cartel marcado por error como IA), y queda en Auditoría con el cambio.
      if (originalDoc?.imageKind === 'ia' && data.imageKind !== undefined && data.imageKind !== 'ia') {
        if (req.user?.collection !== 'users' || req.user.role !== 'admin') throw new APIError('Esta imagen está marcada como «Ilustración generada con IA» y solo la administración puede cambiar su tipo.', 403, undefined, true);
        req.context.auditReason = `Tipo de imagen cambiado por la administración: de «${KIND_LABEL.ia}» a «${KIND_LABEL[String(data.imageKind)] ?? data.imageKind}».`;
      }
      const next = { ...originalDoc, ...data };
      if (!next.rightsHolder || !next.rightsType) throw new APIError('Indica titular y tipo de derechos de la imagen', 400);
      if (next.rightsScope !== 'publicable' && (originalDoc?.publishedUses ?? 0) > 0) throw new APIError('Despublica el contenido antes de retirar los derechos', 400);
      return data;
    }],
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      const fileChanged = operation === 'update' && previousDoc?.filename && (Boolean(req.file) || previousDoc.filename !== doc.filename);
      if (operation === 'update') await syncPublicMedia(req.payload, doc.id, req, fileChanged ? { refresh: true, previous: previousDoc } : {});
      return doc;
    }, auditAfterChange],
    beforeDelete: [async ({ id, req }) => {
      if (await countPublishedUses(req.payload, Number(id), req) > 0) throw new APIError('Despublica el contenido antes de borrar su imagen', 400);
      // Remove a known residual copy before deleting the only record that can identify it.
      await syncPublicMedia(req.payload, Number(id), req);
    }],
    afterDelete: [auditAfterDelete],
  },
  // Punto de interés (focalPoint): al abrir una imagen, «Editar imagen» → punto de interés. Lo respetan todos los recortes
  // de la web (tarjetas, portada, imagen para redes).
  upload: { disableLocalStorage: true, focalPoint: true, crop: true, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'], imageSizes: [{ name: 'card', width: 800 }, { name: 'hero', width: 1600 }] },
  fields: [
    { name: 'imageKind', label: 'Tipo de imagen', type: 'select', defaultValue: 'foto',
      options: Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })),
      admin: { description: '«Cartel o gráfico»: Carteles, programas o gráficos, también si el organizador los hizo con IA. No llevan rótulo de IA. «Ilustración generada con IA»: imágenes que podrían tomarse por reales o que Planta 14 publica como ilustración; llevan siempre el rótulo «Ilustración generada con IA» junto a la imagen y en su pie. Lo decide cada redactor según la norma del manual. Una vez guardada como IA, solo la administración puede cambiar el tipo.' } },
    { name: 'alt', type: 'text', required: true, admin: { description: 'Qué se ve en la foto, para quien no puede verla (lectores de pantalla y buscadores).' } },
    // Con «Cartel o gráfico», la autoría es la procedencia (quién lo difunde u organiza) y en la web sale «Cartel: …».
    { name: 'credit', type: 'text', required: true, admin: { description: 'Autor o autora de la foto, tal como debe aparecer: «Foto: …».',
      components: { Label: '/components/cms-media-fields#CreditLabel', Description: '/components/cms-media-fields#CreditDescription' } } },
    { name: 'sourceURL', type: 'text', admin: { description: 'Opcional: enlace a la foto original si viene de otra web (por ejemplo, su ficha en Wikimedia Commons).' } },
    // Nullable for existing phase-1 records; creation hook requires explicit provenance.
    { name: 'rightsHolder', label: 'Titular de los derechos', type: 'text', admin: { description: 'Obligatorio. Quién tiene los derechos: Planta 14, la persona que hizo la foto, una agencia, un ayuntamiento… En carteles y material de difusión, el organizador o la institución que lo difunde.' } },
    { name: 'rightsType', label: 'Tipo de derechos', type: 'select', options: ['propia', 'licencia', 'autorización', 'institucional', 'difusion'],
      admin: { description: 'Obligatorio. Propia: hecha por Planta 14. Con licencia: p. ej. Creative Commons. Cedida: con permiso de su autor. Institucional: de una administración. Material de difusión: carteles, notas de prensa e imágenes facilitadas por organizadores o instituciones para su difusión.' } },
    { name: 'rightsScope', label: 'Ámbito', type: 'select', required: true, defaultValue: 'demo', options: ['demo', 'publicable'],
      admin: { condition: (data, _s, { user }) => Boolean(data?.id) || user?.role === 'admin', description: 'Se pone en «Publicable» al marcar la declaración de derechos. «Solo demostración» no se puede publicar.' } },
    // Declaración de la redacción al subir una foto (no se guarda como tal: queda en «Declaración de derechos»).
    { name: 'rightsConfirm', label: 'Declaro que Planta 14 tiene derecho a publicar esta imagen (propia, cedida o con una licencia que lo permite) y que la autoría indicada es correcta', type: 'checkbox', virtual: true,
      admin: { readOnly: false, condition: (data) => !data?.id, description: 'Obligatorio para poder publicar la foto. Queda registrado quién y cuándo lo declara.' } },
    { name: 'uploadedBySpace', label: 'Subida por el espacio municipal', type: 'relationship', relationTo: 'municipal-spaces', index: true, admin: { readOnly: true, condition: data => Boolean(data?.uploadedBySpace) } },
    // Maintained by hooks of articles and municipal content: number of published documents using the image.
    { name: 'publishedUses', type: 'number', defaultValue: 0, index: true, admin: { readOnly: true, condition: (data, _s, { user }) => Boolean(data?.id) && shownToAdmin(user) }, access: { create: () => false, update: () => false } },
    // Random object prefix of the current public copy (null when the image is not public).
    { name: 'publicKey', type: 'text', admin: { readOnly: true, condition: (data, _s, { user }) => Boolean(data?.id) && shownToAdmin(user) }, access: { create: () => false, update: () => false } },
    // Bucket that holds the current public copy (to clean the old one after changing PUBLIC_MEDIA_BUCKET).
    { name: 'publicBucket', type: 'text', admin: { readOnly: true, condition: (data, _s, { user }) => Boolean(data?.id) && shownToAdmin(user) }, access: { create: () => false, update: () => false } },
    // Rights declaration made by a municipal account when uploading (who, when, what was declared).
    { name: 'rightsDeclaration', label: 'Declaración de derechos', type: 'group', admin: { readOnly: true, condition: data => Boolean(data?.id) }, fields: [
      { name: 'declared', type: 'checkbox', defaultValue: false },
      { name: 'statement', type: 'textarea' },
      { name: 'declaredBy', type: 'relationship', relationTo: 'users' },
      { name: 'declaredAt', type: 'date' },
    ] },
    loteField,
    { name: 'publicURL', type: 'text', virtual: true, admin: { readOnly: true, condition: (data, _s, { user }) => Boolean(data?.id) && shownToAdmin(user) }, access: { create: () => false, update: () => false },
      hooks: { afterRead: [({ siblingData }) => publicURL(siblingData)] } },
  ],
};

/** Durable log of public-copy operations, written outside request transactions (see cms/public-media.ts). */
export const PublicMediaOps: CollectionConfig = {
  slug: 'public-media-ops',
  labels: { singular: 'Operación de copia pública', plural: 'Operaciones de copias públicas' },
  admin: { group: 'Sistema', defaultColumns: ['createdAt', 'kind', 'status', 'bucket', 'keyPrefix', 'purge'] },
  access: { read: editorialUser, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'kind', type: 'select', required: true, options: ['create', 'delete'] },
    { name: 'mediaId', type: 'number', required: true, index: true },
    { name: 'bucket', type: 'text', required: true },
    { name: 'keyPrefix', type: 'text', required: true, index: true },
    { name: 'objects', type: 'json', required: true },
    { name: 'status', type: 'select', required: true, index: true, defaultValue: 'pending', options: ['pending', 'applied', 'failed', 'cleaned'] },
    { name: 'purge', type: 'select', options: ['none', 'disabled', 'sent', 'failed'] },
    { name: 'error', type: 'text' },
  ],
};
