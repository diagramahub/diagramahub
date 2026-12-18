import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import {
  LoginRequest,
  RegisterRequest,
  User,
  ChangePasswordRequest,
  ResetPasswordRequest,
  ResetPasswordConfirm,
  UpdateProfileRequest,
  InstallationStatus,
  LoginResponse,
  MfaSetupTotpResponse,
  RecoveryCodesResponse,
  MfaVerifyResponse,
  MfaResendResponse,
  MfaStatusResponse,
  PaginatedAdminUsers,
  AdminUserBilling,
  AdminUserStatusFilter,
  AdminUserStatusResult,
} from '../types/auth';
import {
  Project,
  Diagram,
  ProjectWithDiagrams,
  CreateProjectRequest,
  UpdateProjectRequest,
  CreateDiagramRequest,
  UpdateDiagramRequest,
  MoveDiagramRequest,
  DuplicateDiagramRequest,
  Folder,
  FolderWithDiagrams,
  CreateFolderRequest,
  UpdateFolderRequest,
  DiagramSearchResult,
  DiagramFileInfo
} from '../types/project';
import {
  UserAISettings,
  CreateProviderRequest,
  UpdateProviderRequest,
  TestProviderRequest,
  TestProviderResponse,
  GenerateDescriptionRequest,
  GenerateDescriptionResponse,
  RefineDescriptionRequest,
  RefineDescriptionResponse,
  GenerateDiagramRequest,
  GenerateDiagramResponse,
  ImproveDiagramRequest,
  ImproveDiagramResponse,
  AIProviderType,
  FixDiagramRequest,
  FixDiagramResponse,
  ConvertDiagramRequest,
  ConvertDiagramResponse
} from '../types/ai';
import {
  Plan,
  PlanCreate,
  PlanUpdate,
  Subscription,
  UsageSummary,
  CurrencyPriceRequest,
  BillingHistory
} from '../types/subscription';
import {
  PaginatedPromptHistory,
  PromptHistoryEntry
} from '../types/promptHistory';
import {
  ChatSession,
  ChatMessage,
  ChatSessionWithMessages,
  CreateChatSessionRequest,
  SendMessageRequest,
  UpdateMessageStatusRequest,
  UpdateSessionTitleRequest,
  UpdateSessionModelRequest
} from '../types/chat';
import {
  SharedLink,
  SharedLinkInfo,
  SharedDiagram,
  CreateSharedLinkRequest,
  UpdateSharedLinkRequest,
  VerifyAccessCodeRequest
} from '../types/sharing';
import {
  VendorConfigResponse,
  VendorConfigCreate,
  VendorConfigUpdate,
  TestConnectionResponse,
  IntegrationStatus
} from '../types/integrations';
import {
  ActiveOAuthProvider,
  OAuthCallbackRequest,
  OAuthCallbackResponse,
  OAuthAuthorizeResponse
} from '../types/oauth';
import { API_URL } from '../utils/runtimeConfig';
import type { ApiToken, CreateApiTokenRequest, CreatedApiToken } from '../types/apiTokens';
import type {
  CommunityCategory,
  CommunityComment,
  CommunityReport,
  CommunitySort,
  CommunityTab,
  PublicationCard,
  PublicationDetail,
  PublicationPage,
  PublishableType,
  PublishedSource,
  PublishRequest,
  UpdatePublicationRequest,
} from '../types/community';
import type { ActivityHeatmap, CommunityImpact, FavoriteDiagrams } from '../types/dashboard';

export type ProjectExportFormat = 'zip' | 'markdown';
export type ProjectExportVariant = 'ai' | 'standard';

export interface ProjectExportRequest {
  format: ProjectExportFormat;
  variant: ProjectExportVariant;
  descriptions: boolean;
  /** Export only this folder; null/undefined exports the whole project. */
  folderId?: string | null;
}

export interface ProjectExportSummary {
  diagram_count: number;
  folder_count: number;
  size_bytes: number;
  /** ZIP summaries are measured uncompressed: the download is at most this size. */
  size_is_upper_bound: boolean;
  /** Only for the Markdown "ai" variant. */
  estimated_tokens: number | null;
  filename: string;
}

function exportParams(options: ProjectExportRequest): Record<string, string> {
  const params: Record<string, string> = {
    format: options.format,
    variant: options.variant,
    descriptions: String(options.descriptions),
  };
  if (options.folderId) params.folder_id = options.folderId;
  return params;
}

/** File name from a Content-Disposition header (prefers the UTF-8 `filename*`). */
function filenameFromDisposition(header: string | undefined): string | null {
  if (!header) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      /* fall through to the ASCII name */
    }
  }
  const ascii = /filename="([^"]+)"/i.exec(header);
  return ascii ? ascii[1] : null;
}

export interface ProjectImportDiagramPreview {
  title: string;
  diagram_type: string;
  folder: string | null;
  source: string;
  has_description: boolean;
  warnings: string[];
}

export interface RepositoryStats {
  /** False when the server can't reach GitHub or the stats are turned off. */
  available: boolean;
  repository: string;
  url: string;
  stars: number | null;
  forks: number | null;
}

export interface ProjectImportPreview {
  diagram_count: number;
  folder_count: number;
  folders: string[];
  diagrams: ProjectImportDiagramPreview[];
  skipped: { source: string; reason: string }[];
  current_usage: number;
  limit: number | null;
  allowed: boolean;
  target_folder: string | null;
}

export interface ProjectImportResult extends ProjectImportPreview {
  created_diagram_ids: string[];
  created_folder_ids: string[];
}

function importForm(files: File[], folderId: string | null): FormData {
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  if (folderId) form.append('folder_id', folderId);
  return form;
}

/** Keepalive body budget: below the ~64 KiB browser quota, leaving room for headers. */
const KEEPALIVE_MAX_BODY_BYTES = 60_000;

/** `detail` of the 401 the API sends to a session whose account an admin blocked. */
export const ACCOUNT_DISABLED_DETAIL = 'Account disabled';
/** `detail` of a sign-in rejected because the account is blocked. */
export const INACTIVE_USER_DETAIL = 'Inactive user';

/**
 * UI language for the Accept-Language header: i18n stores it under the
 * `language` key (see i18n/config.ts). Only `es` / `en` are supported.
 */
function currentLanguage(): 'es' | 'en' {
  let stored: string | null;
  try {
    stored = localStorage.getItem('language');
  } catch {
    stored = null;
  }
  return stored?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

class ApiService {
  private api: AxiosInstance;
  private publicApi: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: API_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Public axios instance without auth interceptor (for shared link public endpoints)
    this.publicApi = axios.create({
      baseURL: API_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add token and language
    this.api.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        const token = localStorage.getItem('token');
        if (token && config.headers) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        // Send the UI language so the backend localizes emails and AI output
        const lang = currentLanguage();
        if (config.headers) {
          config.headers['Accept-Language'] = lang;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Public API also sends language header
    this.publicApi.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        const lang = currentLanguage();
        if (config.headers) {
          config.headers['Accept-Language'] = lang;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor for error handling
    this.api.interceptors.response.use(
      (response) => response,
      (error) => {
        // A 401 ends the session only if there was one: without a token it is a
        // failed sign-in (wrong password, wrong MFA code), and reloading /login
        // would wipe the error message before the user sees it.
        if (error.response?.status === 401 && localStorage.getItem('token')) {
          // Token expired or invalid, or the account was blocked by an admin
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          window.location.href = error.response?.data?.detail === ACCOUNT_DISABLED_DETAIL
            ? '/login?account_blocked=1'
            : '/login';
        }
        return Promise.reject(error);
      }
    );
  }

  // Auth endpoints
  async checkInstallationStatus(): Promise<InstallationStatus> {
    const response = await this.api.get<InstallationStatus>('/api/v1/users/installation-status');
    return response.data;
  }

  async register(data: RegisterRequest): Promise<User> {
    const response = await this.api.post<User>('/api/v1/users/register', data);
    return response.data;
  }

  async login(data: LoginRequest): Promise<LoginResponse> {
    const response = await this.api.post<LoginResponse>('/api/v1/users/login', data);
    return response.data;
  }

  async getCurrentUser(): Promise<User> {
    const response = await this.api.get<User>('/api/v1/users/me');
    return response.data;
  }

  async updateProfile(data: UpdateProfileRequest): Promise<User> {
    const response = await this.api.put<User>('/api/v1/users/me', data);
    return response.data;
  }

  async changePassword(data: ChangePasswordRequest): Promise<{ message: string }> {
    const response = await this.api.put<{ message: string }>('/api/v1/users/change-password', data);
    return response.data;
  }

  async requestPasswordReset(data: ResetPasswordRequest): Promise<{ message: string; token?: string }> {
    const response = await this.api.post<{ message: string; token?: string }>('/api/v1/users/reset-password-request', data);
    return response.data;
  }

  async confirmPasswordReset(data: ResetPasswordConfirm): Promise<{ message: string }> {
    const response = await this.api.post<{ message: string }>('/api/v1/users/reset-password-confirm', data);
    return response.data;
  }

  // Health check
  async healthCheck(): Promise<{ status: string }> {
    const response = await this.api.get<{ status: string }>('/health');
    return response.data;
  }

  // Project endpoints
  async getProjects(): Promise<Project[]> {
    const response = await this.api.get<Project[]>('/api/v1/projects');
    return response.data;
  }

  async getProject(projectId: string): Promise<ProjectWithDiagrams> {
    const response = await this.api.get<ProjectWithDiagrams>(`/api/v1/projects/${projectId}`);
    return response.data;
  }

  async createProject(data: CreateProjectRequest): Promise<Project> {
    const response = await this.api.post<Project>('/api/v1/projects', data);
    return response.data;
  }

  async updateProject(projectId: string, data: UpdateProjectRequest): Promise<Project> {
    const response = await this.api.put<Project>(`/api/v1/projects/${projectId}`, data);
    return response.data;
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.api.delete(`/api/v1/projects/${projectId}`);
  }

  // Diagram endpoints
  async searchDiagrams(params: { q: string; project_id?: string; type?: string; limit?: number }): Promise<DiagramSearchResult[]> {
    const response = await this.api.get<DiagramSearchResult[]>('/api/v1/diagrams/search', { params });
    return response.data;
  }

  async getDiagram(diagramId: string): Promise<Diagram> {
    const response = await this.api.get<Diagram>(`/api/v1/diagrams/${diagramId}`);
    return response.data;
  }

  async createDiagram(projectId: string, data: CreateDiagramRequest): Promise<Diagram> {
    const response = await this.api.post<Diagram>(`/api/v1/projects/${projectId}/diagrams`, data);
    return response.data;
  }

  async updateDiagram(diagramId: string, data: UpdateDiagramRequest): Promise<Diagram> {
    const response = await this.api.put<Diagram>(`/api/v1/diagrams/${diagramId}`, data);
    return response.data;
  }

  /** Store an image of a freehand diagram (idempotent: the id is the SHA-256 of the bytes). */
  async uploadDiagramFile(diagramId: string, image: Blob, filename = 'image'): Promise<DiagramFileInfo> {
    const form = new FormData();
    form.append('file', image, filename);
    const response = await this.api.post<DiagramFileInfo>(`/api/v1/diagrams/${diagramId}/files`, form, {
      timeout: 60_000,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }

  /** Bytes of an image of one of the user's freehand diagrams. */
  async getDiagramFile(diagramId: string, fileId: string): Promise<Blob> {
    const response = await this.api.get<Blob>(`/api/v1/diagrams/${diagramId}/files/${fileId}`, { responseType: 'blob' });
    return response.data;
  }

  /**
   * Best-effort diagram save while the page is being unloaded (tab close,
   * reload). Uses `fetch` with `keepalive` because an axios request would be
   * cancelled with the page.
   *
   * Browsers cap in-flight keepalive bodies at ~64 KiB of *encoded bytes*, so
   * the size is measured as UTF-8 (a string's `.length` counts UTF-16 units and
   * undercounts accents, ñ, emoji or CJK text). Larger payloads return `null`
   * without sending and rely on the beforeunload warning instead.
   *
   * @returns `null` when not attempted; otherwise a promise resolving to whether
   *   the server accepted it (never rejects, so a quota or network failure is
   *   reported instead of being mistaken for success).
   */
  updateDiagramOnUnload(diagramId: string, data: UpdateDiagramRequest): Promise<boolean> | null {
    const body = JSON.stringify(data);
    if (new TextEncoder().encode(body).byteLength > KEEPALIVE_MAX_BODY_BYTES) return null;
    let token: string | null = null;
    try {
      token = localStorage.getItem('token');
    } catch {
      // storage blocked: send without auth (the server will reject it)
    }
    try {
      return fetch(`${API_URL}/api/v1/diagrams/${diagramId}`, {
        method: 'PUT',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
      }).then(
        (response) => response.ok,
        () => false,
      );
    } catch {
      return Promise.resolve(false);
    }
  }

  async moveDiagram(diagramId: string, data: MoveDiagramRequest): Promise<Diagram> {
    const response = await this.api.post<Diagram>(`/api/v1/diagrams/${diagramId}/move`, data);
    return response.data;
  }

  async duplicateDiagram(diagramId: string, data: DuplicateDiagramRequest): Promise<Diagram> {
    const response = await this.api.post<Diagram>(`/api/v1/diagrams/${diagramId}/duplicate`, data);
    return response.data;
  }

  async deleteDiagram(diagramId: string): Promise<void> {
    await this.api.delete(`/api/v1/diagrams/${diagramId}`);
  }

  // Folder endpoints
  async getFolder(folderId: string): Promise<FolderWithDiagrams> {
    const response = await this.api.get<FolderWithDiagrams>(`/api/v1/folders/${folderId}`);
    return response.data;
  }

  async createFolder(projectId: string, data: CreateFolderRequest): Promise<Folder> {
    const response = await this.api.post<Folder>(`/api/v1/projects/${projectId}/folders`, data);
    return response.data;
  }

  async updateFolder(folderId: string, data: UpdateFolderRequest): Promise<Folder> {
    const response = await this.api.put<Folder>(`/api/v1/folders/${folderId}`, data);
    return response.data;
  }

  async deleteFolder(folderId: string, deleteDiagrams: boolean = false): Promise<void> {
    console.log('API deleteFolder called with:', { folderId, deleteDiagrams });
    const response = await this.api.delete(`/api/v1/folders/${folderId}`, {
      params: { delete_diagrams: deleteDiagrams }
    });
    console.log('Delete folder response:', response.data);
  }

  // AI Provider endpoints
  async getAISettings(): Promise<UserAISettings> {
    const response = await this.api.get<UserAISettings>('/api/v1/ai/settings');
    return response.data;
  }

  async setAutoFixGenerated(enabled: boolean): Promise<UserAISettings> {
    const response = await this.api.put<UserAISettings>('/api/v1/ai/settings/auto-fix', { enabled });
    return response.data;
  }

  async addAIProvider(data: CreateProviderRequest): Promise<UserAISettings> {
    const response = await this.api.post<UserAISettings>('/api/v1/ai/providers', data);
    return response.data;
  }

  async updateAIProvider(providerIndex: number, data: UpdateProviderRequest): Promise<UserAISettings> {
    const response = await this.api.put<UserAISettings>(`/api/v1/ai/providers/${providerIndex}`, data);
    return response.data;
  }

  async removeAIProvider(providerIndex: number): Promise<UserAISettings> {
    const response = await this.api.delete<UserAISettings>(`/api/v1/ai/providers/${providerIndex}`);
    return response.data;
  }

  async setDefaultAIProvider(provider: AIProviderType): Promise<UserAISettings> {
    const response = await this.api.put<UserAISettings>('/api/v1/ai/settings/default-provider', { provider });
    return response.data;
  }

  async testAIProvider(data: TestProviderRequest): Promise<TestProviderResponse> {
    const response = await this.api.post<TestProviderResponse>('/api/v1/ai/test-provider', data);
    return response.data;
  }

  async generateDescription(data: GenerateDescriptionRequest): Promise<GenerateDescriptionResponse> {
    const response = await this.api.post<GenerateDescriptionResponse>('/api/v1/ai/generate-description', data);
    return response.data;
  }

  async refineDescription(data: RefineDescriptionRequest): Promise<RefineDescriptionResponse> {
    const response = await this.api.post<RefineDescriptionResponse>('/api/v1/ai/refine-description', data);
    return response.data;
  }

  async diagramFromImage(data: {
    image: Blob;
    diagramType: string;
    language: 'es' | 'en';
    instructions?: string;
    provider?: string;
    model?: string;
    /** Converting a freehand selection: its texts and links read from the canvas. */
    sketchContext?: string;
    /** Upload progress, 0-1. */
    onUploadProgress?: (fraction: number) => void;
    signal?: AbortSignal;
  }): Promise<GenerateDiagramResponse> {
    const form = new FormData();
    form.append('image', data.image, data.image instanceof File ? data.image.name : 'sketch.png');
    form.append('diagram_type', data.diagramType);
    form.append('language', data.language);
    if (data.instructions) form.append('instructions', data.instructions);
    if (data.provider) form.append('provider', data.provider);
    if (data.model) form.append('model', data.model);
    if (data.sketchContext) form.append('sketch_context', data.sketchContext);
    // multipart explicitly: with the instance's JSON default, axios would turn the
    // FormData into JSON and drop the file.
    const response = await this.api.post<GenerateDiagramResponse>('/api/v1/ai/diagram-from-image', form, {
      timeout: 120_000,
      headers: { 'Content-Type': 'multipart/form-data' },
      signal: data.signal,
      onUploadProgress: data.onUploadProgress
        ? (event) => data.onUploadProgress?.(event.total ? Math.min(event.loaded / event.total, 1) : 0)
        : undefined,
    });
    return response.data;
  }

  async generateDiagram(data: GenerateDiagramRequest): Promise<GenerateDiagramResponse> {
    const response = await this.api.post<GenerateDiagramResponse>('/api/v1/ai/generate-diagram', data);
    return response.data;
  }

  async improveDiagram(data: ImproveDiagramRequest): Promise<ImproveDiagramResponse> {
    const response = await this.api.post<ImproveDiagramResponse>('/api/v1/ai/improve-diagram', data);
    return response.data;
  }

  async fixDiagram(diagramId: string, data: FixDiagramRequest): Promise<FixDiagramResponse> {
    const response = await this.api.post<FixDiagramResponse>(`/api/v1/diagrams/${diagramId}/fix`, data);
    return response.data;
  }

  async convertDiagram(data: ConvertDiagramRequest): Promise<ConvertDiagramResponse> {
    const response = await this.api.post<ConvertDiagramResponse>('/api/v1/diagrams/convert', data);
    return response.data;
  }

  // ============================================================================
  // Subscription & Plans API
  // ============================================================================

  // Plans (Public)
  async getPlans(): Promise<Plan[]> {
    const response = await this.api.get<Plan[]>('/api/v1/plans');
    return response.data;
  }

  async getPlan(planId: string): Promise<Plan> {
    const response = await this.api.get<Plan>(`/api/v1/plans/${planId}`);
    return response.data;
  }

  // Plans (Admin)
  async getAllPlans(): Promise<Plan[]> {
    const response = await this.api.get<Plan[]>('/api/v1/admin/plans');
    return response.data;
  }

  async createPlan(data: PlanCreate): Promise<Plan> {
    const response = await this.api.post<Plan>('/api/v1/admin/plans', data);
    return response.data;
  }

  async updatePlan(planId: string, data: PlanUpdate): Promise<Plan> {
    const response = await this.api.put<Plan>(`/api/v1/admin/plans/${planId}`, data);
    return response.data;
  }

  /**
   * Delete a plan: removed (and archived in the gateway) when it has no active
   * subscribers, otherwise only deactivated by the server. To stop offering a plan,
   * use updatePlan(id, { is_active: false }).
   */
  async deletePlan(planId: string): Promise<void> {
    await this.api.delete(`/api/v1/admin/plans/${planId}`);
  }

  async addPlanPrice(planId: string, data: CurrencyPriceRequest): Promise<Plan> {
    const response = await this.api.post<Plan>(`/api/v1/admin/plans/${planId}/prices`, data);
    return response.data;
  }

  async removePlanPrice(planId: string, currency: string): Promise<Plan> {
    const response = await this.api.delete<Plan>(`/api/v1/admin/plans/${planId}/prices/${currency}`);
    return response.data;
  }

  // Subscriptions
  async getMySubscription(): Promise<Subscription> {
    const response = await this.api.get<Subscription>('/api/v1/subscriptions/me');
    return response.data;
  }

  /** GitHub stars and forks of the open-source repository (asked by the server, cached). */
  async getRepositoryStats(): Promise<RepositoryStats> {
    const response = await this.api.get<RepositoryStats>('/api/v1/about/repository');
    return response.data;
  }

  async getUsageSummary(): Promise<UsageSummary> {
    const response = await this.api.get<UsageSummary>('/api/v1/subscriptions/usage');
    return response.data;
  }

  async initiateCheckout(planId: string): Promise<{ session_url?: string; message?: string }> {
    const response = await this.api.post('/api/v1/subscriptions/checkout', { plan_id: planId });
    return response.data;
  }

  async cancelSubscription(immediate: boolean = false): Promise<void> {
    await this.api.post(`/api/v1/subscriptions/cancel?immediate=${immediate}`);
  }

  async updatePaymentMethod(): Promise<{ session_id: string; session_url: string }> {
    const response = await this.api.post('/api/v1/subscriptions/update-payment-method');
    return response.data;
  }

  // Billing History
  async getBillingHistory(limit: number = 10): Promise<BillingHistory> {
    const response = await this.api.get<BillingHistory>(`/api/v1/subscriptions/billing-history?limit=${limit}`);
    return response.data;
  }

  async downloadInvoice(invoiceId: string): Promise<{ pdf_url: string }> {
    const response = await this.api.get(`/api/v1/subscriptions/invoices/${invoiceId}/pdf-url`);
    return response.data;
  }

  // ============================================================================
  // Community portal
  // ============================================================================

  async listCommunity(params: {
    tab?: CommunityTab;
    q?: string;
    category?: CommunityCategory;
    type?: PublishableType;
    sort?: CommunitySort;
    page?: number;
    page_size?: number;
  }): Promise<PublicationPage> {
    const response = await this.api.get<PublicationPage>('/api/v1/community/diagrams', { params });
    return response.data;
  }

  async getPublication(id: string): Promise<PublicationDetail> {
    const response = await this.api.get<PublicationDetail>(`/api/v1/community/diagrams/${id}`);
    return response.data;
  }

  async getMyPublishedDiagrams(): Promise<PublishedSource[]> {
    const response = await this.api.get<PublishedSource[]>('/api/v1/community/my-published');
    return response.data;
  }

  async getPublicationOfDiagram(diagramId: string): Promise<PublicationCard | null> {
    const response = await this.api.get<PublicationCard | null>(`/api/v1/community/by-diagram/${diagramId}`);
    return response.data;
  }

  async publishDiagram(data: PublishRequest): Promise<PublicationDetail> {
    const response = await this.api.post<PublicationDetail>('/api/v1/community/diagrams', data);
    return response.data;
  }

  async updatePublication(id: string, data: UpdatePublicationRequest): Promise<PublicationDetail> {
    const response = await this.api.put<PublicationDetail>(`/api/v1/community/diagrams/${id}`, data);
    return response.data;
  }

  async unpublishDiagram(id: string): Promise<void> {
    await this.api.delete(`/api/v1/community/diagrams/${id}`);
  }

  async setStar(id: string, starred: boolean): Promise<{ starred: boolean; stars_count: number }> {
    const url = `/api/v1/community/diagrams/${id}/star`;
    const response = starred ? await this.api.put(url) : await this.api.delete(url);
    return response.data;
  }

  async forkPublication(id: string, data: { project_id: string; title?: string; folder_id?: string }): Promise<{ diagram_id: string; project_id: string; title: string }> {
    const response = await this.api.post(`/api/v1/community/diagrams/${id}/fork`, data);
    return response.data;
  }

  async listCommunityComments(id: string): Promise<CommunityComment[]> {
    const response = await this.api.get<CommunityComment[]>(`/api/v1/community/diagrams/${id}/comments`);
    return response.data;
  }

  async addCommunityComment(id: string, data: { text: string; parent_id?: string }): Promise<CommunityComment> {
    const response = await this.api.post<CommunityComment>(`/api/v1/community/diagrams/${id}/comments`, data);
    return response.data;
  }

  async deleteCommunityComment(id: string, commentId: string): Promise<void> {
    await this.api.delete(`/api/v1/community/diagrams/${id}/comments/${commentId}`);
  }

  async reportCommunity(data: { target_type: 'diagram' | 'comment'; target_id: string; reason: string }): Promise<void> {
    await this.api.post('/api/v1/community/reports', data);
  }

  async listCommunityReports(): Promise<CommunityReport[]> {
    const response = await this.api.get<CommunityReport[]>('/api/v1/community/admin/reports');
    return response.data;
  }

  async moderatePublication(id: string, data: { featured?: boolean; hidden?: boolean }): Promise<PublicationDetail> {
    const response = await this.api.put<PublicationDetail>(`/api/v1/community/admin/diagrams/${id}`, data);
    return response.data;
  }

  async moderateCommunityComment(commentId: string, hidden: boolean): Promise<void> {
    await this.api.put(`/api/v1/community/admin/comments/${commentId}`, { hidden });
  }

  async dismissCommunityReports(data: { target_type: 'diagram' | 'comment'; target_id: string }): Promise<void> {
    await this.api.post('/api/v1/community/admin/reports/dismiss', { ...data, reason: 'dismissed' });
  }

  // ============================================================================
  // Personal API tokens
  // ============================================================================

  async listApiTokens(): Promise<ApiToken[]> {
    const response = await this.api.get<ApiToken[]>('/api/v1/api-tokens');
    return response.data;
  }

  async createApiToken(data: CreateApiTokenRequest): Promise<CreatedApiToken> {
    const response = await this.api.post<CreatedApiToken>('/api/v1/api-tokens', data);
    return response.data;
  }

  async revokeApiToken(tokenId: string): Promise<void> {
    await this.api.delete(`/api/v1/api-tokens/${tokenId}`);
  }

  /** Rename a key; its access and expiration can't change. */
  async renameApiToken(tokenId: string, name: string): Promise<ApiToken> {
    const response = await this.api.patch<ApiToken>(`/api/v1/api-tokens/${tokenId}`, { name });
    return response.data;
  }

  /** Revoke a key and issue its replacement (same name, access and lifetime); the new key is returned once. */
  async rotateApiToken(tokenId: string): Promise<CreatedApiToken> {
    const response = await this.api.post<CreatedApiToken>(`/api/v1/api-tokens/${tokenId}/rotate`);
    return response.data;
  }

  // ============================================================================
  // Prompt History API
  // ============================================================================

  async getPromptHistory(params: { page?: number; page_size?: number; search?: string; diagram_id?: string }): Promise<PaginatedPromptHistory> {
    const response = await this.api.get<PaginatedPromptHistory>('/api/v1/prompt-history', { params });
    return response.data;
  }

  async savePromptHistory(data: { prompt_text: string; operation_type: string; diagram_id?: string }): Promise<PromptHistoryEntry> {
    const response = await this.api.post<PromptHistoryEntry>('/api/v1/prompt-history', data);
    return response.data;
  }

  async deletePromptHistory(entryId: string): Promise<void> {
    await this.api.delete(`/api/v1/prompt-history/${entryId}`);
  }

  // ============================================================================
  // Account Deletion API
  // ============================================================================

  async deleteAccount(confirmationPhrase: string): Promise<{ message: string }> {
    const response = await this.api.delete<{ message: string }>('/api/v1/users/me', {
      data: { confirmation_phrase: confirmationPhrase }
    });
    return response.data;
  }

  async getAdminCount(): Promise<{ count: number }> {
    const response = await this.api.get<{ count: number }>('/api/v1/users/admin-count');
    return response.data;
  }

  // ============================================================================
  // Chat Sessions API
  // ============================================================================

  async createChatSession(data: CreateChatSessionRequest): Promise<ChatSession> {
    const response = await this.api.post<ChatSession>('/api/v1/chat-sessions', data);
    return response.data;
  }

  async getChatSessions(diagramId: string): Promise<ChatSession[]> {
    const response = await this.api.get<ChatSession[]>('/api/v1/chat-sessions', {
      params: { diagram_id: diagramId }
    });
    return response.data;
  }

  async getChatSessionWithMessages(sessionId: string): Promise<ChatSessionWithMessages> {
    const response = await this.api.get<ChatSessionWithMessages>(`/api/v1/chat-sessions/${sessionId}`);
    return response.data;
  }

  async updateChatSessionTitle(sessionId: string, data: UpdateSessionTitleRequest): Promise<ChatSession> {
    const response = await this.api.put<ChatSession>(`/api/v1/chat-sessions/${sessionId}`, data);
    return response.data;
  }

  async deleteChatSession(sessionId: string): Promise<void> {
    await this.api.delete(`/api/v1/chat-sessions/${sessionId}`);
  }

  async updateChatSessionModel(sessionId: string, data: UpdateSessionModelRequest): Promise<ChatSession> {
    const response = await this.api.put<ChatSession>(`/api/v1/chat-sessions/${sessionId}/model`, data);
    return response.data;
  }

  async sendChatMessage(sessionId: string, data: SendMessageRequest): Promise<ChatMessage> {
    const response = await this.api.post<ChatMessage>(`/api/v1/chat-sessions/${sessionId}/messages`, data);
    return response.data;
  }

  async deleteChatMessage(sessionId: string, messageId: string): Promise<void> {
    await this.api.delete(`/api/v1/chat-sessions/${sessionId}/messages/${messageId}`);
  }

  async updateMessageStatus(sessionId: string, messageId: string, data: UpdateMessageStatusRequest): Promise<ChatMessage> {
    const response = await this.api.put<ChatMessage>(`/api/v1/chat-sessions/${sessionId}/messages/${messageId}/status`, data);
    return response.data;
  }

  async getProviderUsageStats(): Promise<{ provider_counts: Record<string, number>; total_messages: number }> {
    const response = await this.api.get<{ provider_counts: Record<string, number>; total_messages: number }>('/api/v1/chat-sessions/stats/provider-usage');
    return response.data;
  }

  /** Starred diagrams, most recently edited first, and how many there are. */
  async getFavoriteDiagrams(limit = 10): Promise<FavoriteDiagrams> {
    const response = await this.api.get<FavoriteDiagrams>('/api/v1/diagrams/favorites', { params: { limit } });
    return response.data;
  }

  /** Star or unstar a diagram (it doesn't count as an edit). */
  async setDiagramFavorite(diagramId: string, favorite: boolean): Promise<{ id: string; is_favorite: boolean }> {
    const url = `/api/v1/diagrams/${diagramId}/favorite`;
    const response = favorite ? await this.api.put(url) : await this.api.delete(url);
    return response.data;
  }

  /** Different diagrams worked on per day, ending today in `timeZone`. */
  async getActivityHeatmap(days = 84, timeZone?: string): Promise<ActivityHeatmap> {
    const response = await this.api.get<ActivityHeatmap>('/api/v1/activity/heatmap', {
      params: { days, ...(timeZone ? { tz: timeZone } : {}) },
    });
    return response.data;
  }

  /** What the user's publications have received from the community. */
  async getCommunityImpact(): Promise<CommunityImpact> {
    const response = await this.api.get<CommunityImpact>('/api/v1/community/me/impact');
    return response.data;
  }

  async getRecentDiagrams(): Promise<Array<{ id: string; title: string; diagram_type: string; project_id: string; project_name: string; project_emoji: string; updated_at: string }>> {
    const response = await this.api.get('/api/v1/diagrams/recent');
    return response.data;
  }

  // ============================================================================
  // Shared Links API (Authenticated - for diagram owners)
  // ============================================================================

  async createSharedLink(data: CreateSharedLinkRequest): Promise<SharedLink> {
    const response = await this.api.post<SharedLink>('/api/v1/shared-links', data);
    return response.data;
  }

  async getSharedLinkByDiagram(diagramId: string): Promise<SharedLink> {
    const response = await this.api.get<SharedLink>(`/api/v1/shared-links/diagram/${diagramId}`);
    return response.data;
  }

  async updateSharedLink(linkId: string, data: UpdateSharedLinkRequest): Promise<SharedLink> {
    const response = await this.api.put<SharedLink>(`/api/v1/shared-links/${linkId}`, data);
    return response.data;
  }

  async revokeSharedLink(linkId: string): Promise<void> {
    await this.api.delete(`/api/v1/shared-links/${linkId}`);
  }

  // ============================================================================
  // Shared Links API (Public - no auth, for visitors)
  // ============================================================================

  async getSharedLinkInfo(token: string): Promise<SharedLinkInfo> {
    const response = await this.publicApi.get<SharedLinkInfo>(`/api/v1/shared/${token}/info`);
    return response.data;
  }

  async getSharedDiagram(token: string): Promise<SharedDiagram> {
    const response = await this.publicApi.get<SharedDiagram>(`/api/v1/shared/${token}/diagram`);
    return response.data;
  }

  async verifyAccessCode(token: string, data: VerifyAccessCodeRequest): Promise<SharedDiagram> {
    const response = await this.publicApi.post<SharedDiagram>(`/api/v1/shared/${token}/verify`, data);
    return response.data;
  }

  /** An image of a shared freehand diagram (`fileToken` comes from verifying a protected link). */
  async getSharedDiagramFile(token: string, fileId: string, fileToken?: string | null): Promise<Blob> {
    const response = await this.publicApi.get<Blob>(`/api/v1/shared/${token}/files/${fileId}`, {
      responseType: 'blob',
      params: fileToken ? { file_token: fileToken } : undefined,
    });
    return response.data;
  }

  // ============================================================================
  // Diagram Rendering API (Public — no auth, uses Kroki backend)
  // ============================================================================

  async renderDiagram(source: string, diagramType: string): Promise<string> {
    const response = await this.publicApi.post(
      '/api/v1/diagrams/render',
      { source, diagram_type: diagramType },
      { responseType: 'text', headers: { 'Accept': 'image/svg+xml' } }
    );
    return response.data;
  }

  // ============================================================================
  // Admin Integrations API
  // ============================================================================

  async getIntegrationVendors(category?: string): Promise<VendorConfigResponse[]> {
    const response = await this.api.get<VendorConfigResponse[]>('/api/v1/admin/integrations/vendors', {
      params: category ? { category } : undefined,
    });
    return response.data;
  }

  async getIntegrationStatus(): Promise<IntegrationStatus> {
    const response = await this.api.get<IntegrationStatus>('/api/v1/admin/integrations/status');
    return response.data;
  }

  async createIntegrationVendor(data: VendorConfigCreate): Promise<VendorConfigResponse> {
    const response = await this.api.post<VendorConfigResponse>('/api/v1/admin/integrations/vendors', data);
    return response.data;
  }

  async updateIntegrationVendor(id: string, data: VendorConfigUpdate): Promise<VendorConfigResponse> {
    const response = await this.api.put<VendorConfigResponse>(`/api/v1/admin/integrations/vendors/${id}`, data);
    return response.data;
  }

  async deleteIntegrationVendor(id: string): Promise<void> {
    await this.api.delete(`/api/v1/admin/integrations/vendors/${id}`);
  }

  async testIntegrationVendor(id: string): Promise<TestConnectionResponse> {
    const response = await this.api.post<TestConnectionResponse>(`/api/v1/admin/integrations/vendors/${id}/test`);
    return response.data;
  }

  async setDefaultIntegrationVendor(id: string): Promise<VendorConfigResponse> {
    const response = await this.api.put<VendorConfigResponse>(`/api/v1/admin/integrations/vendors/${id}/set-default`);
    return response.data;
  }

  async getIntegrationVendorConfig(id: string): Promise<{ vendor_id: string; config: Record<string, string> }> {
    const response = await this.api.get<{ vendor_id: string; config: Record<string, string> }>(`/api/v1/admin/integrations/vendors/${id}/config`);
    return response.data;
  }

  // ============================================================================
  // MFA API
  // ============================================================================

  // `password` is required by every MFA change once MFA is enabled.
  async setupTotp(password?: string): Promise<MfaSetupTotpResponse> {
    const response = await this.api.post<MfaSetupTotpResponse>('/api/v1/mfa/setup-totp', { password });
    return response.data;
  }

  async enableTotp(code: string, password?: string): Promise<RecoveryCodesResponse> {
    const response = await this.api.post<RecoveryCodesResponse>('/api/v1/mfa/enable-totp', { code, password });
    return response.data;
  }

  async enableEmailMfa(password?: string): Promise<{ message: string }> {
    const response = await this.api.post<{ message: string }>('/api/v1/mfa/enable-email', { password });
    return response.data;
  }

  async verifyEmailActivation(code: string, password?: string): Promise<RecoveryCodesResponse> {
    const response = await this.api.post<RecoveryCodesResponse>('/api/v1/mfa/verify-email-activation', { code, password });
    return response.data;
  }

  async disableMfa(password: string, method: string): Promise<{ message: string }> {
    const response = await this.api.post<{ message: string }>('/api/v1/mfa/disable', { password, method });
    return response.data;
  }

  async verifyMfaCode(mfaToken: string, code: string, method?: string, isRecoveryCode?: boolean): Promise<MfaVerifyResponse> {
    const response = await this.publicApi.post<MfaVerifyResponse>('/api/v1/mfa/verify', {
      mfa_token: mfaToken,
      code,
      method,
      is_recovery_code: isRecoveryCode,
    });
    return response.data;
  }

  async switchMfaMethod(mfaToken: string, method: string): Promise<{ message: string }> {
    const response = await this.publicApi.post<{ message: string }>('/api/v1/mfa/switch-method', {
      mfa_token: mfaToken,
      method,
    });
    return response.data;
  }

  async resendEmailCode(mfaToken: string): Promise<MfaResendResponse> {
    const response = await this.publicApi.post<MfaResendResponse>('/api/v1/mfa/resend-email-code', {
      mfa_token: mfaToken,
    });
    return response.data;
  }

  async getMfaStatus(): Promise<MfaStatusResponse> {
    const response = await this.api.get<MfaStatusResponse>('/api/v1/mfa/status');
    return response.data;
  }

  async regenerateRecoveryCodes(password: string): Promise<RecoveryCodesResponse> {
    const response = await this.api.post<RecoveryCodesResponse>('/api/v1/mfa/regenerate-recovery-codes', { password });
    return response.data;
  }

  async setDefaultMfaMethod(method: string): Promise<{ message: string }> {
    const response = await this.api.put<{ message: string }>('/api/v1/mfa/default-method', { method });
    return response.data;
  }

  // ============================================================================
  // OAuth API (Public — no auth required)
  // ============================================================================

  async getOAuthProviders(): Promise<ActiveOAuthProvider[]> {
    const response = await this.publicApi.get<ActiveOAuthProvider[]>('/api/v1/oauth/providers');
    return response.data;
  }

  async getOAuthAuthorizeUrl(provider: string): Promise<OAuthAuthorizeResponse> {
    const response = await this.publicApi.get<OAuthAuthorizeResponse>(`/api/v1/oauth/authorize/${provider}`);
    return response.data;
  }

  async oauthCallback(data: OAuthCallbackRequest): Promise<OAuthCallbackResponse> {
    const response = await this.publicApi.post<OAuthCallbackResponse>('/api/v1/oauth/callback', data);
    return response.data;
  }

  // ============================================================================
  // Admin MFA Management API
  // ============================================================================

  async adminGetUsersWithMfa(
    params: { page?: number; page_size?: number; search?: string; status?: AdminUserStatusFilter } = {},
  ): Promise<PaginatedAdminUsers> {
    const response = await this.api.get<PaginatedAdminUsers>('/api/v1/mfa/admin/users', {
      params: { ...params, status: params.status || undefined },
    });
    return response.data;
  }

  /** Block (`isActive=false`) or unblock a user. */
  async adminSetUserStatus(userId: string, isActive: boolean, reason?: string): Promise<AdminUserStatusResult> {
    const response = await this.api.put<AdminUserStatusResult>(`/api/v1/users/admin/${userId}/status`, {
      is_active: isActive,
      reason: reason || null,
    });
    return response.data;
  }

  /** Delete a user and all their data; `confirmEmail` must match the user's email. */
  async adminDeleteUser(userId: string, confirmEmail: string): Promise<{ message: string; subscription_cancelled: boolean }> {
    const response = await this.api.delete<{ message: string; subscription_cancelled: boolean }>(
      `/api/v1/users/admin/${userId}`,
      { data: { confirm_email: confirmEmail } },
    );
    return response.data;
  }

  async adminGetUserBilling(userId: string): Promise<AdminUserBilling> {
    const response = await this.api.get<AdminUserBilling>(`/api/v1/users/admin/${userId}/billing`);
    return response.data;
  }

  async adminResetUserMfa(userId: string): Promise<{ message: string }> {
    const response = await this.api.post<{ message: string }>(`/api/v1/mfa/admin/users/${userId}/reset-mfa`);
    return response.data;
  }

  // ============================================================================
  // Project / folder export
  // ============================================================================

  async getProjectExportSummary(
    projectId: string,
    options: ProjectExportRequest,
  ): Promise<ProjectExportSummary> {
    const response = await this.api.get<ProjectExportSummary>(
      `/api/v1/projects/${projectId}/export/summary`,
      { params: exportParams(options) },
    );
    return response.data;
  }

  /** Downloads the export; the file name comes from the server's Content-Disposition. */
  async downloadProjectExport(
    projectId: string,
    options: ProjectExportRequest,
  ): Promise<{ blob: Blob; filename: string }> {
    const response = await this.api.get(`/api/v1/projects/${projectId}/export`, {
      params: exportParams(options),
      responseType: 'blob',
    });
    const fallback = `export.${options.format === 'zip' ? 'zip' : 'md'}`;
    return {
      blob: response.data,
      filename: filenameFromDisposition(response.headers['content-disposition']) ?? fallback,
    };
  }

  // ============================================================================
  // Project import
  // ============================================================================

  async previewProjectImport(projectId: string, files: File[], folderId: string | null): Promise<ProjectImportPreview> {
    const response = await this.api.post<ProjectImportPreview>(
      `/api/v1/projects/${projectId}/import`,
      importForm(files, folderId),
      { params: { dry_run: 'true' }, headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return response.data;
  }

  async runProjectImport(projectId: string, files: File[], folderId: string | null): Promise<ProjectImportResult> {
    const response = await this.api.post<ProjectImportResult>(
      `/api/v1/projects/${projectId}/import`,
      importForm(files, folderId),
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return response.data;
  }

  async adminExportUsersExcel(): Promise<Blob> {
    const response = await this.api.get('/api/v1/mfa/admin/users/export', {
      responseType: 'blob',
    });
    return response.data;
  }
}

const apiService = new ApiService();
export default apiService;
export { apiService };
