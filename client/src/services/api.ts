const getApiBase = () => {
  if (typeof window !== 'undefined') {
    // 1. Si se definió por variable de entorno Vite
    const envApi = (import.meta as any).env?.VITE_API_URL;
    if (envApi) return envApi;

    // 2. Si estamos en desarrollo local en localhost / 127.0.0.1
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      return '/api';
    }

    // 3. Si la ruta contiene el subdirectorio de pruebas institucional
    const pathLower = window.location.pathname.toLowerCase();
    if (pathLower.includes('/pruebas1/david/mesa_ayuda')) {
      return '/pruebas1/david/mesa_ayuda/api';
    }

    return '/api';
  }
  return 'http://localhost:4000/api';
};


export const API_BASE = getApiBase();

export function getAssetUrl(path?: string | null): string {
  if (!path || !path.trim()) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  let cleanPath = path.replace(/\\/g, '/');
  const uploadsIdx = cleanPath.indexOf('uploads/');
  if (uploadsIdx !== -1) {
    cleanPath = cleanPath.substring(uploadsIdx);
  } else {
    cleanPath = cleanPath.replace(/^\/+/, '');
  }
  
  if (typeof window !== 'undefined') {
    const pathLower = window.location.pathname.toLowerCase();
    if (pathLower.includes('/pruebas1/david/mesa_ayuda')) {
      return `/pruebas1/david/mesa_ayuda/${cleanPath}`;
    }
  }
  return `/${cleanPath}`;
}



export async function apiFetch<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('otic_token');
  
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Si no es FormData, setear Content-Type a application/json
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  let data: any;
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Error del servidor (${response.status}): ${text.slice(0, 100)}`);
    }
    data = { success: true, message: text };
  }

  if (!response.ok) {
    if (response.status === 401 && !endpoint.includes('/auth/login')) {
      localStorage.removeItem('otic_token');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('otic_unauthorized', { detail: data.message }));
      }
    }
    const err: any = new Error(data.message || `Error ${response.status} en la petición al servidor OTIC`);
    err.status = response.status;
    err.code = data.code;
    err.conflictUser = data.conflictUser;
    throw err;
  }

  return data;
}


export const api = {
  // Auth
  login: (email: string, password: string) => 
    apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  ldapLogin: (username: string, password: string) =>
    apiFetch('/auth/ldap-login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  getLdapStatus: () =>
    apiFetch('/auth/ldap-status'),
  register: (data: { nombres?: string; apellidos?: string; nombreCompleto?: string; email: string; password: string; facultadDependencia: string; telefono?: string; anexo?: string }) => 
    apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  getRegistroChallenge: () =>
    apiFetch('/auth/registro-challenge'),
  solicitarCuenta: (data: {
    nombreCompleto: string;
    dni: string;
    condicion: string;
    email: string;
    facultadDependencia: string;
    celular: string;
    anexo?: string;
    challengeToken: string;
    challengeAnswer: string;
    hp?: string;
  }) => apiFetch('/auth/solicitar-cuenta', { method: 'POST', body: JSON.stringify(data) }),
  getProfile: () => 
    apiFetch('/auth/me'),
  completeFirstLogin: (data: {
    newPassword?: string;
    newEmail?: string;
    facultadDependencia?: string;
    telefono?: string;
    anexo?: string;
  }) => apiFetch('/auth/complete-first-login', { method: 'POST', body: JSON.stringify(data) }),
  getUserProfile: () =>
    apiFetch('/users/profile'),
  updateUserProfile: (data: { telefono?: string; anexo?: string; facultadDependencia?: string; ubicacionReferencia?: string }) =>
    apiFetch('/users/profile', { method: 'PUT', body: JSON.stringify(data) }),
  updateThemePreference: (theme: 'light' | 'dark') =>
    apiFetch('/users/profile/theme', { method: 'PUT', body: JSON.stringify({ theme }) }),
  updateProfilePhoto: (formData: FormData) =>
    apiFetch('/users/profile/photo', { method: 'POST', body: formData }),


  // Catalog
  getCategories: (params?: { modulo?: string }) => {
    const query = params?.modulo ? `?modulo=${params.modulo}` : '';
    return apiFetch(`/catalog/categories${query}`);
  },
  getAllCategoriesAdmin: (params?: { modulo?: string }) => {
    const query = params?.modulo ? `?modulo=${params.modulo}` : '';
    return apiFetch(`/catalog/categories/all${query}`);
  },
  createCategory: (data: any) => 
    apiFetch('/catalog/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: number, data: any) =>
    apiFetch(`/catalog/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  reorderCategories: (orders: { id: number; orden: number }[]) =>
    apiFetch('/catalog/categories/reorder', { method: 'PUT', body: JSON.stringify({ orders }) }),
  deleteCategory: (id: number) =>
    apiFetch(`/catalog/categories/${id}`, { method: 'DELETE' }),
  getCatalogBannerConfig: () => apiFetch('/catalog/banner-config'),
  updateCatalogBannerConfig: (data: {
    mode: 'gradient' | 'image';
    gradient: string;
    imageUrl?: string;
    overlayOpacity?: number;
  }) => apiFetch('/catalog/banner-config', { method: 'PUT', body: JSON.stringify(data) }),
  uploadCatalogBannerImage: async (file: File) => {
    const token = localStorage.getItem('otic_token');
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_BASE}/catalog/assets/banner`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.message || 'Error al subir imagen de banner');
    return json;
  },
  listCatalogIcons: () => apiFetch('/catalog/assets/icons'),
  uploadCatalogIcon: async (file: File) => {
    const token = localStorage.getItem('otic_token');
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_BASE}/catalog/assets/icons`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.message || 'Error al subir icono');
    return json;
  },
  deleteCatalogIcon: (fileName: string) =>
    apiFetch(`/catalog/assets/icons/${encodeURIComponent(fileName)}`, { method: 'DELETE' }),

  // Users & Technicians CRUD
  getTechnicians: (params?: { modulo?: string }) => {
    const query = params?.modulo ? `?modulo=${params.modulo}` : '';
    return apiFetch(`/users/technicians${query}`);
  },
  getTechnicianHistory: (id: number) =>
    apiFetch(`/users/technicians/${id}/history`),
  getSolicitants: (params?: { search?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.search) q.append('search', params.search);
    if (params?.limit) q.append('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return apiFetch(`/users/solicitants${qs}`);
  },
  getUsers: (params?: Record<string, string>) => {

    const query = new URLSearchParams(params).toString();
    return apiFetch(`/users${query ? `?${query}` : ''}`);
  },
  getUserById: (id: number) => 
    apiFetch(`/users/${id}`),
  createUser: (data: any) => 
    apiFetch('/users/register', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: number, data: any) => 
    apiFetch(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateUserPhotoByAdmin: (id: number, formData: FormData) =>
    apiFetch(`/users/${id}/photo`, { method: 'POST', body: formData }),
  removeUserPhotoByAdmin: (id: number) =>
    apiFetch(`/users/${id}/photo`, { method: 'POST', body: JSON.stringify({ fotoPerfil: '' }) }),
  updateUserPassword: (id: number, password: string) => 
    apiFetch(`/users/${id}/password`, { method: 'PUT', body: JSON.stringify({ password }) }),
  deleteUser: (id: number) => 
    apiFetch(`/users/${id}`, { method: 'DELETE' }),
  syncLdapUsers: () =>
    apiFetch('/users/sync-ldap', { method: 'POST' }),


  // Tickets
  getTickets: (params?: Record<string, string>) => {
    const query = new URLSearchParams(params).toString();
    return apiFetch(`/tickets${query ? `?${query}` : ''}`);
  },
  getTicketDetail: (id: number) => 
    apiFetch(`/tickets/${id}`),
  getTicketById: (id: number) => 
    apiFetch(`/tickets/${id}`),
  getEquipmentHistory: (numeroInventario: string) =>
    apiFetch(`/tickets/inventory/${encodeURIComponent(numeroInventario.trim())}`),
  getEquipmentSummary: (filters?: { search?: string; modulo?: string; estado?: string }) => {
    const params = new URLSearchParams();
    if (filters?.search) params.append('search', filters.search);
    if (filters?.modulo && filters.modulo !== 'ALL') params.append('modulo', filters.modulo);
    if (filters?.estado && filters.estado !== 'ALL') params.append('estado', filters.estado);
    const qs = params.toString();
    return apiFetch(`/tickets/equipment/summary${qs ? `?${qs}` : ''}`);
  },
  createTicket: (formData: FormData) => 
    apiFetch('/tickets', { method: 'POST', body: formData }),
  purgeTickets: (data: {
    pin: string;
    action: 'selected' | 'all';
    ticketIds?: number[];
    modulo?: string;
  }) =>
    apiFetch('/tickets/purge', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  mergeTickets: (ticketPrincipalId: number, ticketSecundariosIds: number[], motivo: string) =>
    apiFetch('/tickets/merge', {
      method: 'POST',
      body: JSON.stringify({ ticketPrincipalId, ticketSecundariosIds, motivo }),
    }),
  unmergeTicket: (ticketId: number) =>
    apiFetch(`/tickets/${ticketId}/unmerge`, { method: 'POST' }),
  updateStatus: (
    id: number,
    status: string,
    solucionDetalle?: string,
    comentario?: string,
    materialesUsados?: string,
    materialesSobrantes?: string,
    archivo?: File | null
  ) => {
    if (archivo) {
      const formData = new FormData();
      formData.append('estado', status);
      if (solucionDetalle) formData.append('solucionDetalle', solucionDetalle);
      if (comentario) formData.append('comentario', comentario);
      if (materialesUsados) formData.append('materialesUsados', materialesUsados);
      if (materialesSobrantes) formData.append('materialesSobrantes', materialesSobrantes);
      formData.append('file', archivo);
      return apiFetch(`/tickets/${id}/status`, {
        method: 'PUT',
        body: formData,
      });
    }
    return apiFetch(`/tickets/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({
        estado: status,
        solucionDetalle,
        comentario,
        materialesUsados,
        materialesSobrantes,
      }),
    });
  },
  updateTicketStatus: (
    id: number,
    data: {
      estado: string;
      solucionDetalle?: string;
      comentario?: string;
      materialesUsados?: string;
      materialesSobrantes?: string;
      archivo?: File | null;
    }
  ) => {
    if (data.archivo) {
      const formData = new FormData();
      formData.append('estado', data.estado);
      if (data.solucionDetalle) formData.append('solucionDetalle', data.solucionDetalle);
      if (data.comentario) formData.append('comentario', data.comentario);
      if (data.materialesUsados) formData.append('materialesUsados', data.materialesUsados);
      if (data.materialesSobrantes) formData.append('materialesSobrantes', data.materialesSobrantes);
      formData.append('file', data.archivo);
      return apiFetch(`/tickets/${id}/status`, {
        method: 'PUT',
        body: formData,
      });
    }
    return apiFetch(`/tickets/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  assignTechnician: (id: number, tecnicoId: number, complejidad?: string, tecnicosAdicionalesIds?: number[]) => 
    apiFetch(`/tickets/${id}/assign`, { method: 'PUT', body: JSON.stringify({ tecnicoId, complejidad, tecnicosAdicionalesIds }) }),
  deriveTicket: (id: number, nuevoTecnicoId: number, nuevaCategoriaId?: number, nuevaComplejidad?: string, motivo?: string, nuevosTecnicosAdicionalesIds?: number[], conBitacora?: boolean) =>
    apiFetch(`/tickets/${id}/derive`, { method: 'PUT', body: JSON.stringify({ nuevoTecnicoId, nuevaCategoriaId, nuevaComplejidad, motivo, nuevosTecnicosAdicionalesIds, conBitacora }) }),
  observeTicket: (id: number, formData: FormData) =>
    apiFetch(`/tickets/${id}/observe`, { method: 'PUT', body: formData }),
  reopenTicket: (id: number, motivo?: string) =>
    apiFetch(`/tickets/${id}/reopen`, { method: 'PUT', body: JSON.stringify({ motivo }) }),
  submitSurvey: (id: number, puntuacion: number, comentario?: string) =>
    apiFetch(`/tickets/${id}/survey`, { method: 'POST', body: JSON.stringify({ puntuacion, comentario }) }),
  addComment: (id: number, formData: FormData) => 
    apiFetch(`/tickets/${id}/comments`, { method: 'POST', body: formData }),
  addAttachmentsToTicket: (id: number, formData: FormData) =>
    apiFetch(`/tickets/${id}/attachments`, { method: 'POST', body: formData }),
  uploadTicketAttachments: (id: number, formData: FormData) =>
    apiFetch(`/tickets/${id}/attachments`, { method: 'POST', body: formData }),

  // Admin Dashboard & Global
  getDashboardMetrics: (params?: { modulo?: string }) => {
    const query = params?.modulo ? `?modulo=${params.modulo}` : '';
    return apiFetch(`/admin/dashboard${query}`);
  },
  getADRequests: (params?: { search?: string; estado?: string }) => {
    const cleanParams: Record<string, string> = {};
    if (params?.search && params.search.trim() !== '') cleanParams.search = params.search.trim();
    if (params?.estado && params.estado !== 'TODOS') cleanParams.estado = params.estado;
    const query = new URLSearchParams(cleanParams).toString();
    return apiFetch(`/admin/ad-requests${query ? `?${query}` : ''}`);
  },
  updateADRequestStatus: (id: number, estado: 'PENDIENTE' | 'CREADO' | 'RECHAZADO', observacion?: string) =>
    apiFetch(`/admin/ad-requests/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ estado, observacion }),
    }),
  resendADRequest: (id: number, payload?: { urgente?: boolean; nota?: string }) =>
    apiFetch(`/admin/ad-requests/${id}/resend`, {
      method: 'POST',
      body: JSON.stringify(payload || { urgente: true }),
    }),
  getAuditLogsGlobal: (params?: Record<string, string>) => {
    const query = new URLSearchParams(params).toString();
    return apiFetch(`/admin/audit-logs${query ? `?${query}` : ''}`);
  },
  getSystemConfig: () =>
    apiFetch('/admin/config'),
  updateSystemConfig: (clave: string, valor: string, descripcion?: string) =>
    apiFetch('/admin/config', { method: 'POST', body: JSON.stringify({ clave, valor, descripcion }) }),

  // Inspecciones Preventivas de Infraestructura (SIGI UNALM)
  getInspections: (params?: Record<string, string>) => {
    const query = params ? new URLSearchParams(params).toString() : '';
    return apiFetch(`/inspections${query ? `?${query}` : ''}`);
  },
  getInspectionDetail: (id: number) =>
    apiFetch(`/inspections/${id}`),
  generateTicketsFromInspection: (id: number) =>
    apiFetch(`/inspections/${id}/generate-tickets`, { method: 'POST' }),
  generateTicketFromFinding: (findingId: number) =>
    apiFetch(`/inspections/findings/${findingId}/create-ticket`, { method: 'POST' }),
  generateAllCriticalTickets: () =>
    apiFetch('/inspections/generate-all-critical', { method: 'POST' }),

  // Inventario de Materiales e Insumos (Servicios Generales)
  getMaterials: (params?: { search?: string; categoria?: string; estadoStock?: string }) => {
    const cleanParams: Record<string, string> = {};
    if (params?.search && params.search.trim() !== '') cleanParams.search = params.search.trim();
    if (params?.categoria && params.categoria !== 'ALL') cleanParams.categoria = params.categoria;
    if (params?.estadoStock && params.estadoStock !== 'ALL') cleanParams.estadoStock = params.estadoStock;
    const query = new URLSearchParams(cleanParams).toString();
    return apiFetch(`/materials${query ? `?${query}` : ''}`);
  },
  getMaterialDetail: (id: number) =>
    apiFetch(`/materials/${id}`),
  createMaterial: (data: any) =>
    apiFetch('/materials', { method: 'POST', body: JSON.stringify(data) }),
  updateMaterial: (id: number, data: any) =>
    apiFetch(`/materials/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMaterial: (id: number) =>
    apiFetch(`/materials/${id}`, { method: 'DELETE' }),
  registerMaterialMovement: (data: any) =>
    apiFetch('/materials/movimientos', { method: 'POST', body: JSON.stringify(data) }),
  getMaterialMovements: (params?: { materialId?: number; limit?: number }) => {
    const cleanParams: Record<string, string> = {};
    if (params?.materialId) cleanParams.materialId = String(params.materialId);
    if (params?.limit) cleanParams.limit = String(params.limit);
    const query = new URLSearchParams(cleanParams).toString();
    return apiFetch(`/materials/movimientos${query ? `?${query}` : ''}`);
  },

  // Facultades, Dependencias y Unidades Orgánicas UNALM
  getDependencias: () =>
    apiFetch('/dependencias'),
  getAdminDependencias: () =>
    apiFetch('/dependencias/admin'),
  createDependencia: (data: { nombre: string; categoria: string; sigla?: string | null; activo?: boolean; orden?: number }) =>
    apiFetch('/dependencias', { method: 'POST', body: JSON.stringify(data) }),
  updateDependencia: (id: number, data: { nombre?: string; categoria?: string; sigla?: string | null; activo?: boolean; orden?: number }) =>
    apiFetch(`/dependencias/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDependencia: (id: number) =>
    apiFetch(`/dependencias/${id}`, { method: 'DELETE' }),

  // Generador Inteligente de Especificaciones Técnicas (EE.TT. - Anexo N° 02 UNALM & Perú Compras)
  getEettConfig: () =>
    apiFetch('/eett/config'),
  updateEettConfig: (data: {
    moduloActivo?: boolean;
    permisoSolicitante?: boolean;
    permisoValidadorOtic?: boolean;
    cacheTtlMeses?: number;
    geminiModelo?: string;
    cronAutoRefresh?: boolean;
    cronHora?: string;
    jefaturaFirmante?: string;
    jefaturaCargo?: string;
    unidadOperativaDefecto?: string;
    poiPeiDefecto?: string;
  }) =>
    apiFetch('/eett/config', { method: 'PUT', body: JSON.stringify(data) }),
  getEettAccessControl: () =>
    apiFetch('/eett/access-control'),
  updateEettRolesAccess: (rolesPermisos: Record<string, 'NONE' | 'GENERATE' | 'VALIDATE'>) =>
    apiFetch('/eett/access-control/roles', { method: 'PUT', body: JSON.stringify({ rolesPermisos }) }),
  searchEettAccessUsers: (q: string) =>
    apiFetch(`/eett/access-control/users/search?q=${encodeURIComponent(q)}`),
  upsertEettUserAccess: (data: { usuarioId: number; nivel: 'NONE' | 'GENERATE' | 'VALIDATE'; nota?: string }) =>
    apiFetch('/eett/access-control/users', { method: 'POST', body: JSON.stringify(data) }),
  deleteEettUserAccess: (usuarioId: number) =>
    apiFetch(`/eett/access-control/users/${usuarioId}`, { method: 'DELETE' }),
  testEettGeminiConnection: () =>
    apiFetch('/eett/test-connection', { method: 'POST' }),
  getEettPlantillas: (all = false) =>
    apiFetch(`/eett/plantillas${all ? '?all=1' : ''}`),
  createEettPlantilla: (data: any) =>
    apiFetch('/eett/plantillas', { method: 'POST', body: JSON.stringify(data) }),
  updateEettPlantilla: (id: number, data: any) =>
    apiFetch(`/eett/plantillas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteEettPlantilla: (id: number) =>
    apiFetch(`/eett/plantillas/${id}`, { method: 'DELETE' }),
  generateEettDraft: (data: {
    query: string;
    cantidad?: number;
    dependencia?: string;
    finalidadPublica?: string;
    modalidadCompra?: 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO';
    plantillaId?: number | null;
    forzarRenovacion?: boolean;
  }) =>
    apiFetch('/eett/generate', { method: 'POST', body: JSON.stringify(data) }),
  getEettCache: () =>
    apiFetch('/eett/cache'),
  createEettCacheItem: (data: any) =>
    apiFetch('/eett/cache', { method: 'POST', body: JSON.stringify(data) }),
  updateEettCacheItem: (id: number, data: any) =>
    apiFetch(`/eett/cache/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  refreshEettCacheItem: (id: number) =>
    apiFetch(`/eett/cache/${id}/refresh`, { method: 'POST' }),
  runEettAutoRefreshNow: () =>
    apiFetch('/eett/cache/run-auto-refresh', { method: 'POST' }),
  deleteEettCacheItem: (id: number) =>
    apiFetch(`/eett/cache/${id}`, { method: 'DELETE' }),
  purgeExpiredEettCache: () =>
    apiFetch('/eett/cache/expired', { method: 'DELETE' }),
  getEettSolicitudes: (params?: { estado?: string; search?: string }) => {
    const cleanParams: Record<string, string> = {};
    if (params?.estado && params.estado !== 'ALL') cleanParams.estado = params.estado;
    if (params?.search && params.search.trim() !== '') cleanParams.search = params.search.trim();
    const query = new URLSearchParams(cleanParams).toString();
    return apiFetch(`/eett/solicitudes${query ? `?${query}` : ''}`);
  },
  createEettSolicitud: (data: any) =>
    apiFetch('/eett/solicitudes', { method: 'POST', body: JSON.stringify(data) }),
  updateEettSolicitud: (id: number, data: any) =>
    apiFetch(`/eett/solicitudes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteEettSolicitud: (id: number) =>
    apiFetch(`/eett/solicitudes/${id}`, { method: 'DELETE' }),
  uploadEettSignedPdf: (id: number, formData: FormData) =>
    apiFetch(`/eett/solicitudes/${id}/digital-sign`, { method: 'POST', body: formData }),
  signEettFromBrowser: (id: number, data: {
    mode: 'LOCAL_AGENT' | 'X509_PFX' | 'INSTITUTIONAL_VB';
    certificatePem?: string;
    signatureBase64?: string;
    canonicalPayload?: string;
    firmanteNombre?: string;
    firmanteCargo?: string;
    observacionFirma?: string;
    firmaEstado?: 'VB_TECNICO_FIRMADO' | 'FIRMADO_COMPLETO';
    aprobarValidadoOtic?: boolean;
  }) =>
    apiFetch(`/eett/solicitudes/${id}/browser-sign`, { method: 'POST', body: JSON.stringify(data) }),
  verifyEettPublicQr: (code: string) =>
    apiFetch(`/eett/verify-public/${encodeURIComponent(code)}`),
  downloadEettSignedPdf: async (id: number, filename?: string) => {
    const token = localStorage.getItem('otic_token');
    const response = await fetch(`${API_BASE}/eett/solicitudes/${id}/signed-pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      throw new Error('No se pudo descargar el PDF firmado');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `EE_TT_${id}_FIRMADO.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  fetchEettOfficialPdfBlob: async (doc: any): Promise<Blob> => {
    const token = localStorage.getItem('otic_token');
    const isSaved = Boolean(doc?.id && doc?.codigo_correlativo && doc.codigo_correlativo !== 'BORRADOR-ANEXO02');
    const response = isSaved
      ? await fetch(`${API_BASE}/eett/solicitudes/${doc.id}/official-pdf`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
      : await fetch(`${API_BASE}/eett/official-pdf-preview`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(doc),
        });
    if (!response.ok) {
      throw new Error('No se pudo generar el PDF Oficial Anexo N° 02');
    }
    return response.blob();
  },
  downloadAttendedReportPdf: async (filters: {
    search?: string;
    filterRating?: string;
    categoriaId?: number;
    tecnicoId?: number;
    dateFrom?: string;
    dateTo?: string;
    modulo?: string;
  }) => {
    const token = localStorage.getItem('otic_token');
    const response = await fetch(`${API_BASE}/tickets/attended-report/pdf`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(filters),
    });
    if (!response.ok) {
      throw new Error('No se pudo descargar el reporte PDF de requerimientos atendidos (verifique que el servidor backend haya sido reiniciado)');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_atendidos_UNALM_${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  downloadAttendedReportExcel: async (filters: {
    search?: string;
    filterRating?: string;
    categoriaId?: number;
    tecnicoId?: number;
    dateFrom?: string;
    dateTo?: string;
    modulo?: string;
  }) => {
    const token = localStorage.getItem('otic_token');
    const response = await fetch(`${API_BASE}/tickets/attended-report/excel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(filters),
    });
    if (!response.ok) {
      throw new Error('No se pudo descargar el Excel de requerimientos atendidos');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_atendidos_UNALM_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  getPublicCsatInfo: (token: string) =>
    apiFetch(`/tickets/public-csat/${encodeURIComponent(token)}`),
  submitPublicCsat: (data: { token: string; score?: number; comentario?: string }) =>
    apiFetch('/tickets/public-csat', { method: 'POST', body: JSON.stringify(data) }),

  // Explorador FileServer (Exclusivo Admin General)
  getFileServerList: (path = '') =>
    apiFetch(`/admin/fileserver/list?path=${encodeURIComponent(path)}`),
  createFileServerFolder: (parentPath: string, name: string) =>
    apiFetch('/admin/fileserver/folder', { method: 'POST', body: JSON.stringify({ parentPath, name }) }),
  uploadFileServerFiles: (path: string, files: FileList | File[]) => {
    const fd = new FormData();
    fd.append('path', path);
    Array.from(files).forEach((f) => fd.append('files', f));
    return apiFetch(`/admin/fileserver/upload?path=${encodeURIComponent(path)}`, { method: 'POST', body: fd });
  },
  renameFileServerItem: (path: string, newName: string) =>
    apiFetch('/admin/fileserver/rename', { method: 'PUT', body: JSON.stringify({ path, newName }) }),
  deleteFileServerItem: (path: string) =>
    apiFetch('/admin/fileserver/item', { method: 'DELETE', body: JSON.stringify({ path }) }),
  fetchFileServerBlob: async (path: string, inline = false): Promise<Blob> => {
    const token = localStorage.getItem('otic_token');
    const res = await fetch(
      `${API_BASE}/admin/fileserver/download?path=${encodeURIComponent(path)}${inline ? '&inline=1' : ''}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
    if (!res.ok) throw new Error('No se pudo obtener el archivo del FileServer');
    return res.blob();
  },

  // Seguridad Login & Alertas de Acceso Anómalo (Exclusivo Admin General)
  getSecurityAlerts: () => apiFetch('/admin/security-alerts'),
  getSecurityIncidentTrace: (params: { clave?: string; email?: string; ip?: string }) => {
    const qs = new URLSearchParams();
    if (params.clave) qs.set('clave', params.clave);
    if (params.email) qs.set('email', params.email);
    if (params.ip) qs.set('ip', params.ip);
    return apiFetch(`/admin/security-alerts/trace?${qs.toString()}`);
  },
  unlockSecurityKey: (clave: string) =>
    apiFetch('/admin/security-alerts/unlock', { method: 'POST', body: JSON.stringify({ clave }) }),

  // Usuarios en Línea & Análisis Detallado de Auditoría
  getOnlineUsers: (minutes = 10) => apiFetch(`/admin/online-users?minutes=${minutes}`),
  getAuditLogTrace: (id: number) => apiFetch(`/admin/audit-logs/${id}/trace`),
  logout: () => apiFetch('/auth/logout', { method: 'POST' }),
  checkLoginUser: (identifier: string) =>
    apiFetch(`/auth/check-user?identifier=${encodeURIComponent(identifier)}`),
};

