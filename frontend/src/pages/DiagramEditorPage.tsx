import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import {
  renderDiagram as renderDiagramUtil,
  isServerRenderedType,
} from "../utils/diagramRenderer";
import { escapeHtml, sanitizeSvg } from "../utils/sanitize";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import api from "../services/api";
import type {
  DiagramExportData,
  ExportOptions,
  ExportMetadata,
} from "../utils/exportService";
import { EXPORT_ERROR_KEYS } from "../utils/exportService";
import { MarkdownExporter } from "../utils/markdownExporter";
import { SvgExporter } from "../utils/svgExporter";
import {
  Project,
  ProjectWithDiagrams,
  Diagram,
  CreateDiagramRequest,
  UpdateDiagramRequest,
} from "../types/project";
import { AIProviderType, UserAISettings } from "../types/ai";
import DeleteFolderModal from "../components/DeleteFolderModal";
import ConfirmModal from "../components/ConfirmModal";
import Tooltip from "../components/Tooltip";
import AIChatPanel from "../components/AIChatPanel";
import NoAIProviderModal from "../components/NoAIProviderModal";
import UpgradePlanModal from "../components/UpgradePlanModal";
import MarkdownEditor from "../components/MarkdownEditor";
import { DiagramDiffView } from "../components/DiagramDiffView";
import { DiagramConversionModal } from "../components/DiagramConversionModal";
import FreehandCanvas from "../components/FreehandCanvas";
import type { FreehandCanvasHandle, FreehandElement, FreehandImageStore } from "../types/freehand";
import { SketchConversionModal } from "../components/SketchConversionModal";
import { downloadBlob } from "../utils/download";
import ShareDiagramModal from "../components/ShareDiagramModal";
import ExportDiagramModal, { type ExportContentOptions } from "../components/ExportDiagramModal";
import ExportProjectModal from "../components/ExportProjectModal";
import ImportProjectModal from "../components/ImportProjectModal";
import type { ProjectImportResult } from "../services/api";
import DiagramCodePanel from "../components/DiagramCodePanel";
import DiagramFileBrowser from "../components/DiagramFileBrowser";
import { LiveClock } from "../components/LiveClock";
import { PinIcon } from "../components/PinIcon";
import { ErrorToast } from "../components/ErrorToast";
import { dateLocale } from "../utils/locale";
import MoveDiagramModal from "../components/MoveDiagramModal";
import CloneDiagramModal from "../components/CloneDiagramModal";
import { EditorSkeleton } from "../components/Skeleton";
import { useSetPresentationMode } from "../contexts/PresentationContext";
import { useTouchZoomPan } from "../hooks/useTouchZoomPan";
import { useIsMobile } from "../hooks/useIsMobile";
import MobileBottomToolbar from "../components/MobileBottomToolbar";
import BottomSheet from "../components/BottomSheet";
import { useDiagramErrorDetection } from "../hooks/useDiagramErrorDetection";
import { FixDiagramResponse, ConvertDiagramResponse } from "../types/ai";
import { configInitBlockManager, splitFrontmatter } from "../utils/configInitBlockManager";
import { plantUMLConfigManager } from "../utils/plantUMLConfigManager";
import { d2ConfigManager, D2_THEMES } from "../utils/d2ConfigManager";
import { apiErrorDetail, apiErrorMessage, apiErrorStatus, resourceLimitDetail } from "../utils/apiError";
import {
  MERMAID_CURVES,
  MERMAID_DEFAULTS,
  MERMAID_FONT_SIZES,
  MERMAID_LAYOUTS,
  MERMAID_LOOKS,
  MERMAID_THEMES,
} from "../utils/mermaidOptions";
import { PublishToCommunityModal } from "../components/community/PublishToCommunityModal";
import { PublicBadge } from "../components/community/PublicBadge";
import { FavoriteStarButton } from "../components/FavoriteStarButton";
import { usePublishedDiagrams } from "../hooks/usePublishedDiagrams";
import { useNonPassiveWheel } from "../hooks/useNonPassiveWheel";
import { MarkdownPreview } from "../components/MarkdownPreview";
import { SaveStatusIndicator, type SaveStatus } from "../components/SaveStatusIndicator";
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/** File explorer column width bounds (px). */
const FILE_BROWSER_MIN_WIDTH = 200;
const FILE_BROWSER_MAX_WIDTH = 480;
const FILE_BROWSER_DEFAULT_WIDTH = 256;
/** Width of the explorer resize handle (`w-1.5`). */
const FILE_BROWSER_HANDLE_WIDTH = 6;
const clampFileBrowserWidth = (width: number) =>
  Math.min(Math.max(width, FILE_BROWSER_MIN_WIDTH), FILE_BROWSER_MAX_WIDTH);

/** Stable empty selection for the sketch conversion dialog when it's closed. */
const EMPTY_IDS: string[] = [];

/** A hand-drawn seed that stays the same for a diagram (0-999). */
const seedForDiagram = (id: string) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % 1000;
};

export default function DiagramEditorPage() {
  const { projectId, diagramId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [project, setProject] = useState<ProjectWithDiagrams | null>(null);
  const [currentDiagram, setCurrentDiagram] = useState<Diagram | null>(null);
  const [diagramCode, setDiagramCode] = useState(
    "graph TD\n  A[Start] --> B[End]",
  );
  const [diagramTitle, setDiagramTitle] = useState("New Diagram");
  const [diagramDescription, setDiagramDescription] = useState("");
  const [diagramTheme, setDiagramTheme] = useState<string>(MERMAID_DEFAULTS.theme);
  const [diagramLayout, setDiagramLayout] = useState<string>(MERMAID_DEFAULTS.layout);
  const [diagramLook, setDiagramLook] = useState<string>(MERMAID_DEFAULTS.look);
  const [diagramCurve, setDiagramCurve] = useState<string>(MERMAID_DEFAULTS.curve);
  const [diagramFontFamily, setDiagramFontFamily] = useState("");
  const [diagramFontSize, setDiagramFontSize] = useState("16");
  const [plantUMLTheme, setPlantUMLTheme] = useState("");
  const [d2ThemeId, setD2ThemeId] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<"code" | "description">("code");

  // Background customization state
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [backgroundPattern, setBackgroundPattern] = useState("plain");

  // Helper function to generate background styles
  const getBackgroundStyle = (): React.CSSProperties => {
    if (backgroundPattern === "plain") {
      return { backgroundColor };
    }

    if (backgroundPattern === "dots") {
      return {
        backgroundColor,
        backgroundImage: `radial-gradient(circle, #00000015 1px, transparent 1px)`,
        backgroundSize: "20px 20px",
      };
    }

    if (backgroundPattern === "grid") {
      return {
        backgroundColor,
        backgroundImage: `
          linear-gradient(to right, #00000010 1px, transparent 1px),
          linear-gradient(to bottom, #00000010 1px, transparent 1px)
        `,
        backgroundSize: "20px 20px",
      };
    }

    return { backgroundColor };
  };

  // Helper function to generate frontmatter
  const generateFrontmatter = (
    theme: string,
    layout: string,
    look: string,
    curve: string,
    fontFamily: string,
    fontSize: string,
  ): string => {
    // The default layout (ELK) is left to Mermaid: naming it forces ELK on
    // diagrams with their own engine, and a mindmap then fails to render.
    const layoutLine = layout && layout !== MERMAID_DEFAULTS.layout ? `\n  layout: ${layout}` : "";
    let config = `---\nconfig:\n  theme: ${theme}${layoutLine}\n  look: ${look}\n  flowchart:\n    curve: ${curve}`;

    // Add themeVariables if fontFamily or fontSize are set
    if (fontFamily || fontSize) {
      config += `\n  themeVariables:`;
      if (fontFamily) {
        config += `\n    fontFamily: "${fontFamily}"`;
      }
      if (fontSize) {
        config += `\n    fontSize: "${fontSize}px"`;
      }
    }

    config += `\n---\n`;
    return config;
  };

  // Helper function to format time ago
  const getTimeAgo = (date: Date | null): string => {
    if (!date) return "";
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    if (seconds < 10) return t("editor.timeAgoJustNow");
    if (seconds < 60) return t("editor.timeAgoSeconds", { count: seconds });
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return t("editor.timeAgoMinutes", { count: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return t("editor.timeAgoHours", { count: hours });
    return t("editor.timeAgoDays", { count: Math.floor(hours / 24) });
  };

  // Freehand diagrams manage their own canvas interactions (pan, zoom, selection)
  const isFreehandDiagram = currentDiagram?.diagram_type === "freehand";

  // Generate full code with frontmatter for rendering
  const fullDiagramCode = useMemo(() => {
    if (currentDiagram?.diagram_type === "mermaid") {
      // Remove init block from diagram code before adding frontmatter for rendering
      const parseResult = configInitBlockManager.parseConfig(diagramCode);
      const codeWithoutInit = parseResult.contentWithoutInit;
      // The diagram brings its own front matter (e.g. `config: flowchart:
      // stepNumbers`): a second one in front would break it, so the editor's
      // settings go after it as an init block, without the keys it sets.
      if (splitFrontmatter(codeWithoutInit).frontmatter) {
        return configInitBlockManager.embedConfig(codeWithoutInit, {
          theme: diagramTheme,
          layout: diagramLayout,
          look: diagramLook,
          curve: diagramCurve || undefined,
          fontFamily: diagramFontFamily || undefined,
          fontSize: diagramFontSize ? parseInt(diagramFontSize) : undefined,
        });
      }
      return (
        generateFrontmatter(
          diagramTheme,
          diagramLayout,
          diagramLook,
          diagramCurve,
          diagramFontFamily,
          diagramFontSize,
        ) + codeWithoutInit
      );
    } else if (currentDiagram?.diagram_type === "plantuml") {
      // For PlantUML, the theme is already embedded in the content
      // Just return the code as-is (theme directive is part of PlantUML syntax)
      return diagramCode;
    } else if (currentDiagram?.diagram_type === "d2") {
      // For D2, embed theme via vars block for rendering
      const parseResult = d2ConfigManager.parseTheme(diagramCode);
      const codeWithoutTheme = parseResult.contentWithoutTheme;
      return d2ConfigManager.embedTheme(codeWithoutTheme, {
        themeId: d2ThemeId,
      });
    }
    return diagramCode;
  }, [
    diagramCode,
    diagramTheme,
    diagramLayout,
    diagramLook,
    diagramCurve,
    diagramFontFamily,
    diagramFontSize,
    d2ThemeId,
    currentDiagram,
  ]);
  const [loading, setLoading] = useState(true);
  // Switching diagrams inside the same project keeps the editor mounted and only
  // fades the preview while the next diagram loads and renders (no skeleton flash).
  const [isSwitchingDiagram, setIsSwitchingDiagram] = useState(false);
  // Guards against a slow earlier load overwriting a newer one (fast clicking).
  const loadSeq = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const mermaidRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Ref to track if we're updating from UI controls (to avoid infinite loops)
  const isUpdatingFromUI = useRef(false);

  // Zoom and pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [startPan, setStartPan] = useState({ x: 0, y: 0 });

  // Touch gestures (pinch-to-zoom + single-finger pan)
  const touchHandlers = useTouchZoomPan({ zoom, pan, setZoom, setPan });

  // Export options state
  const [showExportModal, setShowExportModal] = useState(false);
  const [showChatPanel, setShowChatPanel] = useState(false);
  const [exportOptions, setExportOptions] = useState<ExportContentOptions>({
    includeDescription: true,
    includeProjectInfo: true,
    transparentBackground: false,
  });
  // Imperative API of the freehand canvas (PNG export)
  const freehandHandleRef = useRef<FreehandCanvasHandle | null>(null);
  // Images of a freehand sketch live apart from its scene JSON, stored per diagram
  const freehandDiagramId = currentDiagram?.id;
  const freehandImageStore = useMemo<FreehandImageStore | undefined>(() => {
    if (!freehandDiagramId) return undefined;
    return {
      load: (fileId) => api.getDiagramFile(freehandDiagramId, fileId),
      save: async (image) => (await api.uploadDiagramFile(freehandDiagramId, image)).file_id,
    };
  }, [freehandDiagramId]);
  const [exportingFormat, setExportingFormat] = useState<'png' | 'pdf' | 'markdown' | 'svg' | null>(null);
  // PNG export resolution: 1x = screen, 2x = standard (default), 3x = print/high
  const [pngScale, setPngScale] = useState<1 | 2 | 3>(2);

  // Folder state
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    new Set(),
  );
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderColor, setNewFolderColor] = useState("#3B82F6");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  // Drag & drop state
  const [draggedDiagramId, setDraggedDiagramId] = useState<string | null>(null);
  const [dropTargetFolderId, setDropTargetFolderId] = useState<string | null>(
    null,
  );

  // New diagram modal state
  const [showNewDiagramModal, setShowNewDiagramModal] = useState(false);
  const [newDiagramName, setNewDiagramName] = useState("");
  const [newDiagramFolderId, setNewDiagramFolderId] = useState<string | null>(
    null,
  );
  const [newDiagramType, setNewDiagramType] = useState<
    "mermaid" | "plantuml" | "d2" | "dbml" | "freehand"
  >("mermaid");
  const [creatingDiagram, setCreatingDiagram] = useState(false);
  const [isFirstDiagram, setIsFirstDiagram] = useState(false);
  const [upgradePlan, setUpgradePlan] = useState<{
    resourceType: string;
    currentUsage: number;
    limit: number;
    publicCounts?: boolean;
  } | null>(null);

  // Autosave state
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  useDocumentTitle(currentDiagram?.title ?? project?.name, saveStatus === "pending" || saveStatus === "saving" ? "• " : "");
  const [lastSavedTime, setLastSavedTime] = useState<Date | null>(null);

  // Collapsible panels state
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sync presentation mode to the layout context (hides sidebar)
  const setPresentationMode = useSetPresentationMode();
  useEffect(() => {
    setPresentationMode(isFullscreen);
  }, [isFullscreen, setPresentationMode]);

  // Mobile detection
  const isMobile = useIsMobile();

  // Floating panels state
  // A pinned file browser stays open across outside clicks and page loads (desktop only).
  const [isFileBrowserPinned, setIsFileBrowserPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem("fileBrowserPinned") === "true";
    } catch {
      return false;
    }
  });
  // Project / folder export dialog (folderId preselects the folder scope)
  const [exportProjectModal, setExportProjectModal] = useState<{
    isOpen: boolean;
    folderId: string | null;
  }>({ isOpen: false, folderId: null });
  // Import dialog: files come from a drop (or null to pick them), into a folder or the root
  const [importModal, setImportModal] = useState<{
    isOpen: boolean;
    folderId: string | null;
    files: File[] | null;
  }>({ isOpen: false, folderId: null, files: null });
  const openImport = (files: File[] | null, folderId: string | null) =>
    setImportModal({ isOpen: true, folderId, files });
  const [showFloatingSidebar, setShowFloatingSidebar] = useState(
    () => isFileBrowserPinned && !isMobile,
  );
  const [fileBrowserWidth, setFileBrowserWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("fileBrowserWidth"));
      return saved ? clampFileBrowserWidth(saved) : FILE_BROWSER_DEFAULT_WIDTH;
    } catch {
      return FILE_BROWSER_DEFAULT_WIDTH;
    }
  });
  const [showCodeView, setShowCodeView] = useState(false);
  const [codePanelWidth, setCodePanelWidth] = useState(350);
  const isResizingCode = useRef(false);
  const [showDescriptionView, setShowDescriptionView] = useState(false);
  // Edit mode of the description lives here so closing/reopening the panel keeps it.
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const descriptionEditingRef = useRef(false);
  descriptionEditingRef.current = descriptionEditing;
  const [isDescriptionPinned, setIsDescriptionPinned] = useState(false);
  const [descriptionPanelWidth, setDescriptionPanelWidth] = useState(384);
  const [descriptionFontSize, setDescriptionFontSize] = useState(14);
  const isResizingDescription = useRef(false);
  const [chatPanelWidth, setChatPanelWidth] = useState(400);
  const isResizingChat = useRef(false);
  const [preferredProvider, setPreferredProvider] = useState<string | null>(
    null,
  );
  const [preferredModel, setPreferredModel] = useState<string | null>(null);
  const [showAppearanceEditor, setShowAppearanceEditor] = useState(false);

  // Project selector state
  const [showProjectSelector, setShowProjectSelector] = useState(false);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [projectSearchQuery, setProjectSearchQuery] = useState("");
  const projectSelectorRef = useRef<HTMLDivElement>(null);

  // AI generation state
  const [generatingDescription, setGeneratingDescription] = useState(false);
  const [showDescriptionConfirmModal, setShowDescriptionConfirmModal] =
    useState(false);
  const [generatedDescription, setGeneratedDescription] = useState("");
  const [refineInput, setRefineInput] = useState("");
  const [refining, setRefining] = useState(false);
  const [aiSettings, setAiSettings] = useState<UserAISettings | null>(null);
  const [showNoAIModal, setShowNoAIModal] = useState(false);

  // Copy code state
  const [codeCopied, setCodeCopied] = useState(false);

  // Fix diagram state
  const [showFixDiffModal, setShowFixDiffModal] = useState(false);
  const [fixResult, setFixResult] = useState<FixDiagramResponse | null>(null);
  const [fixError, setFixError] = useState<string | null>(null);

  // Conversion state
  const [showConversionModal, setShowConversionModal] = useState(false);
  const [conversionResult, setConversionResult] = useState<ConvertDiagramResponse | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [showConvertMenu, setShowConvertMenu] = useState(false);
  // When true, re-center the diagram (fit to screen) after the next successful render.
  // When true, the next rendered diagram is re-centered (fit to screen).
  // Used after a type conversion and after cloning a diagram.
  const fitOnNextRender = useRef(false);

  useEffect(() => {
    if (!isConverting) return;

    const blockKeyboardInput = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const previousOverflow = document.body.style.overflow;

    document.addEventListener("keydown", blockKeyboardInput, true);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", blockKeyboardInput, true);
      document.body.style.overflow = previousOverflow;
    };
  }, [isConverting]);

  // Share diagram state
  const [showShareModal, setShowShareModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const { published: publishedDiagrams, refreshPublished } = usePublishedDiagrams();
  const currentPublication = diagramId ? publishedDiagrams.get(diagramId) : undefined;
  const [isShared, setIsShared] = useState(false);

  // Use error detection hook
  const diagramError = useDiagramErrorDetection(
    diagramCode,
    currentDiagram?.diagram_type || "mermaid",
  );

  // Render error state (from Kroki)
  const [renderError, setRenderError] = useState<string | null>(null);

  // Load AI Settings
  useEffect(() => {
    const loadAISettings = async () => {
      try {
        const settings = await api.getAISettings();
        setAiSettings(settings);
      } catch (err) {
        console.error("Error loading AI settings:", err);
      }
    };
    loadAISettings();
  }, []);

  const validateAIConfiguration = () => {
    if (
      !aiSettings ||
      !aiSettings.providers ||
      aiSettings.providers.length === 0
    ) {
      setShowNoAIModal(true);
      return false;
    }
    return true;
  };

  const conversionProvider =
    preferredProvider || aiSettings?.default_provider || null;
  const conversionModel =
    preferredModel ||
    aiSettings?.providers.find(
      (provider) =>
        provider.provider === conversionProvider && provider.is_active,
    )?.model ||
    null;

  // Check shared status when diagram loads
  const checkSharedStatus = async (id: string) => {
    try {
      const link = await api.getSharedLinkByDiagram(id);
      // Check if link is active and not expired
      const isActive = link.is_active;
      const isNotExpired =
        !link.expires_at || new Date(link.expires_at) > new Date();
      setIsShared(isActive && isNotExpired);
    } catch {
      setIsShared(false);
    }
  };

  useEffect(() => {
    if (diagramId) {
      checkSharedStatus(diagramId);
    } else {
      setIsShared(false);
    }
  }, [diagramId]);

  // Inline editing state
  const [isEditingDiagramTitle, setIsEditingDiagramTitle] = useState(false);
  const [editingDiagramTitle, setEditingDiagramTitle] = useState("");

  // Close floating panels when clicking outside (desktop only — mobile uses BottomSheets)
  useEffect(() => {
    if (isMobile) return; // BottomSheets handle their own dismissal via backdrop & swipe

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      // Only close floating sidebar on click outside, unless it is pinned
      if (
        !isFileBrowserPinned &&
        !target.closest(".floating-sidebar") &&
        !target.closest(".floating-sidebar-button")
      ) {
        setShowFloatingSidebar(false);
      }
      // Only close appearance editor on click outside
      if (
        !target.closest(".floating-appearance") &&
        !target.closest(".floating-appearance-button")
      ) {
        setShowAppearanceEditor(false);
      }
      // Description panel: only close on click outside if not pinned
      // BUT don't close if clicking on any toolbar button (code toggle, appearance, etc.)
      if (
        !target.closest(".floating-description") &&
        !target.closest(".floating-description-button") &&
        !target.closest(".floating-description-resize-handle") &&
        !target.closest(".floating-code-button") &&
        !target.closest(".floating-appearance-button") &&
        !target.closest(".floating-sidebar-button")
      ) {
        // Never while editing it (the click may be in the code editor to check
        // something), nor for clicks inside a dialog opened from the panel.
        if (!isDescriptionPinned && !descriptionEditingRef.current && !target.closest('[role="dialog"]')) {
          setShowDescriptionView(false);
        }
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isDescriptionPinned, isFileBrowserPinned, isMobile]);

  // Persist the file browser width
  useEffect(() => {
    try {
      localStorage.setItem("fileBrowserWidth", String(fileBrowserWidth));
    } catch {
      // Storage unavailable — the width just won't persist.
    }
  }, [fileBrowserWidth]);

  const handleFileBrowserResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = fileBrowserWidth;

      const handleMouseMove = (event: MouseEvent) => {
        setFileBrowserWidth(
          clampFileBrowserWidth(startWidth + event.clientX - startX),
        );
      };

      const handleMouseUp = () => {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [fileBrowserWidth],
  );

  const handleFileBrowserResizeKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 64 : 16;
    const next: Record<string, number> = {
      ArrowLeft: fileBrowserWidth - step,
      ArrowRight: fileBrowserWidth + step,
      Home: FILE_BROWSER_MIN_WIDTH,
      End: FILE_BROWSER_MAX_WIDTH,
    };
    if (e.key in next) {
      e.preventDefault();
      setFileBrowserWidth(clampFileBrowserWidth(next[e.key]));
    }
  };

  // Persist the file browser pin preference
  useEffect(() => {
    try {
      localStorage.setItem("fileBrowserPinned", String(isFileBrowserPinned));
    } catch {
      // Storage unavailable (private mode) — the preference just won't persist.
    }
  }, [isFileBrowserPinned]);

  // Restore which folders the user left expanded in this project (saved by toggleFolder).
  useEffect(() => {
    if (!projectId) return;
    let saved: string[] = [];
    try {
      const raw = localStorage.getItem(`expandedFolders_${projectId}`);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        saved = parsed.filter((id): id is string => typeof id === "string");
      }
    } catch {
      // Ignore unreadable storage and start collapsed.
    }
    setExpandedFolders(new Set(saved));
  }, [projectId]);

  const clearError = useCallback(() => setError(null), []);

  // Ctrl/Cmd+B toggles the file browser (desktop)
  useEffect(() => {
    if (isMobile) return;
    const handleToggleShortcut = (event: KeyboardEvent) => {
      // Ctrl/Cmd+B is "bold" inside the markdown description editor — leave it alone there.
      if ((event.target as HTMLElement | null)?.closest?.(".EasyMDEContainer")) {
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "b"
      ) {
        event.preventDefault();
        setShowFloatingSidebar((prev) => !prev);
      }
    };
    document.addEventListener("keydown", handleToggleShortcut);
    return () => document.removeEventListener("keydown", handleToggleShortcut);
  }, [isMobile]);

  // Close convert menu when clicking outside
  useEffect(() => {
    if (!showConvertMenu) return;
    const handleClickOutsideConvert = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest("[data-convert-menu]")) {
        setShowConvertMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutsideConvert);
    return () =>
      document.removeEventListener("mousedown", handleClickOutsideConvert);
  }, [showConvertMenu]);

  // Close project selector when clicking outside
  useEffect(() => {
    const handleClickOutsideProjectSelector = (event: MouseEvent) => {
      if (
        projectSelectorRef.current &&
        !projectSelectorRef.current.contains(event.target as Node)
      ) {
        setShowProjectSelector(false);
        setProjectSearchQuery("");
      }
    };

    const handleEscapeProjectSelector = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowProjectSelector(false);
        setProjectSearchQuery("");
      }
    };

    if (showProjectSelector) {
      document.addEventListener("mousedown", handleClickOutsideProjectSelector);
      document.addEventListener("keydown", handleEscapeProjectSelector);
    }
    return () => {
      document.removeEventListener(
        "mousedown",
        handleClickOutsideProjectSelector,
      );
      document.removeEventListener("keydown", handleEscapeProjectSelector);
    };
  }, [showProjectSelector]);

  // Fetch all projects when selector opens
  const handleOpenProjectSelector = async () => {
    setShowProjectSelector((prev) => !prev);
    if (!showProjectSelector && allProjects.length === 0) {
      setLoadingProjects(true);
      try {
        const projects = await api.getProjects();
        setAllProjects(projects);
      } catch (err) {
        console.error("Error loading projects:", err);
      } finally {
        setLoadingProjects(false);
      }
    }
  };

  // Filter projects based on search query
  const filteredProjects = useMemo(() => {
    if (!projectSearchQuery.trim()) return allProjects;
    const query = projectSearchQuery.toLowerCase();
    return allProjects.filter((p) => p.name.toLowerCase().includes(query));
  }, [allProjects, projectSearchQuery]);

  // Handle project selection from dropdown
  const handleSelectProject = (selectedProjectId: string) => {
    setShowProjectSelector(false);
    setProjectSearchQuery("");
    if (selectedProjectId !== projectId) {
      navigate(`/projects/${selectedProjectId}`);
    }
  };

  // Diagram search state for floating sidebar
  const [diagramSearchQuery, setDiagramSearchQuery] = useState("");

  // Toolbar title: while switching, show the target diagram's name from the tree
  // right away. Display only — diagramTitle itself must not change mid-switch,
  // or the autosave would read it as a rename of the previous diagram.
  const toolbarTitle = useMemo(() => {
    if (!isSwitchingDiagram || !project || !diagramId) return diagramTitle;
    const target =
      project.diagrams.find((d) => d.id === diagramId) ??
      project.folders.flatMap((f) => f.diagrams).find((d) => d.id === diagramId);
    return target?.title ?? diagramTitle;
  }, [isSwitchingDiagram, project, diagramId, diagramTitle]);

  // Filter diagrams and folders based on search query for floating sidebar
  const filteredSidebarData = useMemo(() => {
    if (!project) return { diagrams: [], folders: [] };
    const query = diagramSearchQuery.toLowerCase().trim();
    if (!query) return { diagrams: project.diagrams, folders: project.folders };

    const filteredDiagrams = project.diagrams.filter((d) =>
      d.title.toLowerCase().includes(query),
    );
    const filteredFolders = project.folders
      .map((folder) => ({
        ...folder,
        diagrams: folder.diagrams.filter((d) =>
          d.title.toLowerCase().includes(query),
        ),
      }))
      .filter(
        (folder) =>
          folder.name.toLowerCase().includes(query) ||
          folder.diagrams.length > 0,
      );

    return { diagrams: filteredDiagrams, folders: filteredFolders };
  }, [project, diagramSearchQuery]);

  // Code panel resize handler
  const handleCodeResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      isResizingCode.current = true;
      const startX = e.clientX;
      const startWidth = codePanelWidth;

      const handleMouseMove = (e: MouseEvent) => {
        if (!isResizingCode.current) return;
        const delta = e.clientX - startX;
        const newWidth = Math.min(Math.max(startWidth + delta, 200), 800);
        setCodePanelWidth(newWidth);
      };

      const handleMouseUp = () => {
        isResizingCode.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [codePanelWidth],
  );

  // Description panel resize handler
  const handleDescriptionResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      isResizingDescription.current = true;
      const startX = e.clientX;
      const startWidth = descriptionPanelWidth;

      const handleMouseMove = (e: MouseEvent) => {
        if (!isResizingDescription.current) return;
        const delta = startX - e.clientX;
        const newWidth = Math.min(Math.max(startWidth + delta, 280), 700);
        setDescriptionPanelWidth(newWidth);
      };

      const handleMouseUp = () => {
        isResizingDescription.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [descriptionPanelWidth],
  );

  const handleChatResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      isResizingChat.current = true;
      const startX = e.clientX;
      const startWidth = chatPanelWidth;

      const handleMouseMove = (event: MouseEvent) => {
        if (!isResizingChat.current) return;
        const delta = startX - event.clientX;
        const newWidth = Math.min(Math.max(startWidth + delta, 320), 700);
        setChatPanelWidth(newWidth);
      };

      const handleMouseUp = () => {
        isResizingChat.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [chatPanelWidth],
  );

  useEffect(() => {
    if (typeof window === "undefined" || !diagramId) return;
    const savedWidth = window.localStorage.getItem(
      `chatPanelWidth_${diagramId}`,
    );
    if (savedWidth) {
      const parsed = Number(savedWidth);
      if (!Number.isNaN(parsed)) {
        setChatPanelWidth(Math.min(Math.max(parsed, 320), 700));
      }
    }
  }, [diagramId]);

  useEffect(() => {
    if (typeof window === "undefined" || !diagramId) return;
    window.localStorage.setItem(
      `chatPanelWidth_${diagramId}`,
      String(chatPanelWidth),
    );
  }, [diagramId, chatPanelWidth]);

  // Update time ago display every minute
  useEffect(() => {
    const interval = setInterval(() => {
      // Force re-render to update time display
      if (lastSavedTime) {
        setLastSavedTime(new Date(lastSavedTime));
      }
    }, 60000); // Update every minute

    return () => clearInterval(interval);
  }, [lastSavedTime]);

  // Handle Escape key to exit fullscreen
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isFullscreen]);

  // Delete confirmation modal state
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [deleteFolderModal, setDeleteFolderModal] = useState<{
    isOpen: boolean;
    folderId: string | null;
    folderName: string;
    diagramCount: number;
  }>({
    isOpen: false,
    folderId: null,
    folderName: "",
    diagramCount: 0,
  });

  const [deleteDiagramModal, setDeleteDiagramModal] = useState<{
    isOpen: boolean;
    diagramId: string | null;
    diagramName: string;
  }>({
    isOpen: false,
    diagramId: null,
    diagramName: "",
  });
  const [moveDiagramModal, setMoveDiagramModal] = useState<{
    isOpen: boolean;
    diagramId: string | null;
    diagramName: string;
  }>({
    isOpen: false,
    diagramId: null,
    diagramName: "",
  });
  const [cloneDiagramModal, setCloneDiagramModal] = useState<{
    isOpen: boolean;
    diagramId: string | null;
    diagramName: string;
  }>({
    isOpen: false,
    diagramId: null,
    diagramName: "",
  });

  // Helper functions for localStorage
  const getLastViewedDiagram = (projectId: string): string | null => {
    try {
      return localStorage.getItem(`lastDiagram_${projectId}`);
    } catch {
      return null;
    }
  };

  const saveLastViewedDiagram = (projectId: string, diagramId: string) => {
    try {
      localStorage.setItem(`lastDiagram_${projectId}`, diagramId);
    } catch (err) {
      console.warn("Failed to save last viewed diagram:", err);
    }
  };

  // Mermaid initialization is handled by the renderDiagram utility

  // Load project and diagram
  useEffect(() => {
    initialLoadComplete.current = false;
    loadProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load on route change only; loadProject reads the state it is about to replace
  }, [projectId, diagramId]);

  // Save last viewed diagram when diagramId changes
  useEffect(() => {
    if (projectId && diagramId) {
      saveLastViewedDiagram(projectId, diagramId);
    }
  }, [projectId, diagramId]);

  const loadProject = async () => {
    if (!projectId) return;
    const seq = ++loadSeq.current;
    const isDiagramSwitch = !!project && project.id === projectId && !!diagramId;

    try {
      if (isDiagramSwitch) {
        setIsSwitchingDiagram(true);
      } else {
        setLoading(true);
      }
      setError(null);
      const projectData = await api.getProject(projectId);
      if (seq !== loadSeq.current) return; // a newer navigation took over
      setProject(projectData);

      if (diagramId) {
        // Load existing diagram - check in root diagrams
        let diagram = projectData.diagrams.find((d) => d.id === diagramId);
        let diagramFolderId = null;

        // If not found in root, check in folders
        if (!diagram) {
          for (const folder of projectData.folders) {
            diagram = folder.diagrams.find((d) => d.id === diagramId);
            if (diagram) {
              diagramFolderId = folder.id;
              break;
            }
          }
        }

        if (diagram) {
          setCurrentDiagram(diagram);

          // For Mermaid diagrams, keep the full content with init block
          // The init block will be parsed for UI controls but kept in the code editor
          if (diagram.diagram_type === "mermaid") {
            const parseResult = configInitBlockManager.parseConfig(
              diagram.content,
            );

            if (parseResult.config) {
              // Use parsed config from content to populate UI controls
              setDiagramTheme(parseResult.config.theme);
              setDiagramLayout(parseResult.config.layout);
              setDiagramLook(parseResult.config.look);
              setDiagramFontFamily(parseResult.config.fontFamily || "");
              setDiagramFontSize(
                parseResult.config.fontSize?.toString() || "16",
              );
              setDiagramCurve(parseResult.config.curve || MERMAID_DEFAULTS.curve);
            } else {
              // Fallback to default values if no init block found
              setDiagramTheme(MERMAID_DEFAULTS.theme);
              setDiagramLayout(MERMAID_DEFAULTS.layout);
              setDiagramLook(MERMAID_DEFAULTS.look);
              setDiagramFontFamily("");
              setDiagramFontSize("16");
              setDiagramCurve(MERMAID_DEFAULTS.curve);
            }

            // Keep the full content (with init block if present)
            setDiagramCode(diagram.content);
          } else if (diagram.diagram_type === "plantuml") {
            // For PlantUML diagrams, parse theme from content
            const parseResult = plantUMLConfigManager.parseTheme(
              diagram.content,
            );

            if (parseResult.config?.theme) {
              // Use parsed theme from content to populate UI controls
              setPlantUMLTheme(parseResult.config.theme);
            } else {
              // Fallback to default value if no theme directive found
              setPlantUMLTheme("");
            }

            // Keep the full content (with theme directive if present)
            setDiagramCode(diagram.content);
          } else {
            // For D2 and other server-rendered types, parse theme if D2
            if (diagram.diagram_type === "d2") {
              const parseResult = d2ConfigManager.parseTheme(diagram.content);
              if (parseResult.config?.themeId !== undefined) {
                setD2ThemeId(parseResult.config.themeId);
              } else {
                setD2ThemeId(0);
              }
            }
            setDiagramCode(diagram.content);
          }

          setDiagramDescription(diagram.description || "");
          setDiagramTitle(diagram.title);

          // Load background config (always from config object, never from init/theme block)
          setBackgroundColor(diagram.config.background_color || "#ffffff");
          setBackgroundPattern(diagram.config.background_pattern || "plain");

          setSelectedFolderId(diagram.folder_id || null);
          // Restore viewport position
          setZoom(diagram.viewport_zoom || 1);
          setPan({ x: diagram.viewport_x || 0, y: diagram.viewport_y || 0 });

          // Restore user preferences
          if (diagram.user_preferences) {
            if (diagram.user_preferences.description_pinned) {
              setIsDescriptionPinned(true);
              setShowDescriptionView(true);
            }
            if (diagram.user_preferences.description_font_size) {
              setDescriptionFontSize(
                diagram.user_preferences.description_font_size,
              );
            }
            if (diagram.user_preferences.description_panel_width) {
              setDescriptionPanelWidth(
                diagram.user_preferences.description_panel_width,
              );
            }
            if (diagram.user_preferences.chat_panel_width) {
              setChatPanelWidth(diagram.user_preferences.chat_panel_width);
            }
            if (diagram.user_preferences.preferred_provider) {
              setPreferredProvider(diagram.user_preferences.preferred_provider);
            }
            if (diagram.user_preferences.preferred_model) {
              setPreferredModel(diagram.user_preferences.preferred_model);
            }
          }

          // If diagram is inside a folder, expand that folder
          if (diagramFolderId) {
            setExpandedFolders((prev) => {
              const newSet = new Set(prev);
              newSet.add(diagramFolderId);
              return newSet;
            });
          }
        } else {
          setError(t("editor.diagramNotFound"));
          setIsSwitchingDiagram(false);
        }
      } else {
        // No diagramId in URL - try to load last viewed diagram or first available
        let targetDiagram = null;

        // Try to get last viewed diagram from localStorage
        const lastViewedId = getLastViewedDiagram(projectId);
        if (lastViewedId) {
          // Try to find the last viewed diagram in root diagrams
          targetDiagram = projectData.diagrams.find(
            (d) => d.id === lastViewedId,
          );

          // If not found in root, check in folders
          if (!targetDiagram) {
            for (const folder of projectData.folders) {
              targetDiagram = folder.diagrams.find(
                (d) => d.id === lastViewedId,
              );
              if (targetDiagram) break;
            }
          }
        }

        // If no last viewed diagram or it doesn't exist anymore, get first available
        if (!targetDiagram) {
          // First, try to find a diagram outside of folders (root diagrams)
          if (projectData.diagrams.length > 0) {
            targetDiagram = projectData.diagrams[0];
          } else {
            // If no root diagrams, find first diagram in first folder
            for (const folder of projectData.folders) {
              if (folder.diagrams.length > 0) {
                targetDiagram = folder.diagrams[0];
                break;
              }
            }
          }
        }

        if (targetDiagram) {
          // Navigate to the target diagram
          navigate(`/projects/${projectId}/diagrams/${targetDiagram.id}`, {
            replace: true,
          });
        } else {
          // No diagrams at all - show modal to create first diagram
          setIsFirstDiagram(true);
          setShowNewDiagramModal(true);
        }
      }
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setError(t("editor.loadProjectError"));
      setIsSwitchingDiagram(false);
      console.error(err);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };

  /**
   * Reveal the workspace once the new diagram is on screen: two animation frames
   * let the browser lay out and paint the injected SVG (plus the restored
   * zoom/pan) before the cover fades out, so nothing pops in afterwards.
   */
  const finishDiagramSwitch = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setIsSwitchingDiagram(false)),
    );
  };

  // Safety net: never leave the workspace covered if a render path doesn't report
  // back (generous, since server-rendered types wait on Kroki).
  useEffect(() => {
    if (!isSwitchingDiagram) return;
    const timeout = setTimeout(() => setIsSwitchingDiagram(false), 10000);
    return () => clearTimeout(timeout);
  }, [isSwitchingDiagram]);

  // Render diagram (Mermaid or PlantUML)
  const renderSeq = useRef(0);
  const lastRenderedDiagramId = useRef<string | null>(null);
  useEffect(() => {
    const renderId = ++renderSeq.current;
    const doRender = async () => {
      if (!mermaidRef.current) return;

      try {
        // The previous SVG stays on screen until the new one is ready, so there
        // is no blank frame while rendering (on diagram switch or while typing).

        // Detect diagram type
        const diagramType = currentDiagram?.diagram_type || "mermaid";

        // Freehand diagrams are rendered by FreehandCanvas, not here
        if (diagramType === "freehand") {
          mermaidRef.current.innerHTML = "";
          finishDiagramSwitch();
          // Consume any pending fit request (e.g. after cloning a freehand diagram)
          if (fitOnNextRender.current) {
            fitOnNextRender.current = false;
            handleFitToScreen();
          }
          return;
        }

        // Validate code is not empty
        if (!diagramCode.trim()) {
          const label = isServerRenderedType(diagramType)
            ? diagramType.toUpperCase()
            : "Mermaid";
          mermaidRef.current.innerHTML = `<div class="text-gray-400 p-4 text-center">${escapeHtml(t("editor.preview.empty", { label }))}</div>`;
          finishDiagramSwitch();
          return;
        }

        // Use centralized rendering utility
        const result = await renderDiagramUtil(fullDiagramCode, diagramType);

        // A newer render started meanwhile — don't paint stale output over it.
        if (!mermaidRef.current || renderId !== renderSeq.current) return;

        if ("svg" in result) {
          // Sanitize before injecting: source may be untrusted/imported content
          mermaidRef.current.innerHTML = sanitizeSvg(result.svg);
          setRenderError(null);
          finishDiagramSwitch();

          // Re-center the newly rendered diagram when requested
          // (after a type conversion or after cloning).
          if (fitOnNextRender.current) {
            fitOnNextRender.current = false;
            setTimeout(() => handleFitToScreen(), 100);
          }
        } else {
          throw new Error(result.error);
        }
      } catch (err) {
        if (!mermaidRef.current || renderId !== renderSeq.current) return;
        finishDiagramSwitch();
        const errorMessage =
          err instanceof Error ? err.message : "Unknown error";
        setRenderError(errorMessage);

        // Only show error if it's not just "Syntax error in text" (which is too generic)
        if (errorMessage.includes("Syntax error in text")) {
          mermaidRef.current.innerHTML = `<div class="text-amber-600 dark:text-amber-400 p-4 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
            <p class="font-semibold mb-2">⚠️ ${escapeHtml(t("editor.preview.syntaxErrorTitle"))}</p>
            <p class="text-sm">${escapeHtml(t("editor.preview.syntaxErrorCheck"))}</p>
            <ul class="text-sm list-disc ml-5 mt-2">
              <li>${escapeHtml(t("editor.preview.syntaxErrorType"))}</li>
              <li>${escapeHtml(t("editor.preview.syntaxErrorArrows"))}</li>
              <li>${escapeHtml(t("editor.preview.syntaxErrorEscape"))}</li>
              <li>${escapeHtml(t("editor.preview.syntaxErrorQuotes"))}</li>
            </ul>
          </div>`;
        } else {
          mermaidRef.current.innerHTML = `<div class="text-red-500 dark:text-red-400 p-4 border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 rounded-lg">
            <p class="font-semibold mb-2">❌ ${escapeHtml(t("editor.preview.renderError"))}</p>
            <p class="text-sm">${escapeHtml(errorMessage)}</p>
          </div>`;
        }
      }
    };

    // Render a newly opened diagram at once; while typing, wait for a pause.
    // (The check was inverted: with a diagram open, every keystroke rendered,
    // which for PlantUML/D2/DBML meant one Kroki request per key.)
    const openedId = currentDiagram?.id ?? null;
    if (lastRenderedDiagramId.current !== openedId) {
      lastRenderedDiagramId.current = openedId;
      void doRender();
      return;
    }
    const delay = isServerRenderedType(currentDiagram?.diagram_type || "mermaid") ? 450 : 250;
    const debounce = setTimeout(() => void doRender(), delay);
    return () => clearTimeout(debounce);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleFitToScreen is declared later and redeclared every render; the effect reruns on code changes
  }, [fullDiagramCode, currentDiagram, diagramCode, t]);

  // Autosave
  // ---------------------------------------------------------------------------
  // * Baseline: the first payload computed for each loaded diagram is taken as
  //   "already saved", so merely opening a diagram never writes (it used to,
  //   bumping updated_at and reshuffling the dashboard's Recent list).
  // * A save is only scheduled when the payload differs from the last saved one.
  // * The pending save lives in a ref, so switching diagrams, leaving the editor
  //   or hiding/closing the tab flushes it instead of dropping the last 1.5 s
  //   of edits (the debounce cleanup used to cancel it silently).
  type PendingSave = { id: string; payload: UpdateDiagramRequest; key: string };
  const autosaveBaseline = useRef<{ id: string; key: string } | null>(null);
  // Latest save not yet confirmed by the server. It stays set while its PUT is
  // in flight (only a success clears it), so closing the page mid-request still
  // warns and resends it through the keepalive fallback.
  const pendingSave = useRef<PendingSave | null>(null);
  // The save whose PUT is currently in flight (avoids sending it twice).
  const inFlightSave = useRef<PendingSave | null>(null);

  // Saves are serialized: never two autosave PUTs at once, so a slow earlier
  // request can't land after (and overwrite) a newer one. A save requested while
  // another is in flight waits in `pendingSave`; when the in-flight one settles,
  // only the newest pending save is sent.
  const persistDiagram = useCallback(async function persist(save: PendingSave) {
    if (inFlightSave.current) return; // sent from the finally below once it settles
    // Already confirmed or replaced by a newer edit (e.g. Ctrl+S saved it and then
    // its debounce timer fired): nothing to send.
    if (pendingSave.current !== save) return;
    inFlightSave.current = save;
    try {
      setSaveStatus("saving");
      await api.updateDiagram(save.id, save.payload);
      // Confirmed: no longer pending, unless a newer edit replaced it meanwhile.
      if (pendingSave.current === save) pendingSave.current = null;
      if (autosaveBaseline.current?.id === save.id) {
        autosaveBaseline.current = { id: save.id, key: save.key };
      }
      setSaveStatus("saved");
      setLastSavedTime(new Date());

      // Reflect title/content/description/folder in the explorer tree
      const { title, content, description, folder_id } = save.payload;
      setProject((prev) => {
        if (!prev) return prev;
        const patch = (list: Diagram[]) =>
          list.map((d) =>
            d.id === save.id
              ? {
                  ...d,
                  title: title ?? d.title,
                  content: content ?? d.content,
                  description: description ?? d.description,
                  folder_id: folder_id ?? null,
                }
              : d,
          );
        return {
          ...prev,
          diagrams: patch(prev.diagrams),
          folders: prev.folders.map((f) => ({ ...f, diagrams: patch(f.diagrams) })),
        };
      });

      // "Guardado" for 2 s, then "Guardado hace…" — unless a newer edit is waiting.
      setTimeout(() => {
        setSaveStatus((status) => (status === "saved" ? "idle" : status));
      }, 2000);
      if (pendingSave.current) setSaveStatus("pending");
    } catch (err) {
      console.error("Error autosaving:", err);
      setSaveStatus("error");
      // Over the code size cap: retrying can't help until the code gets shorter.
      const detail = apiErrorDetail(err) as { error?: string; limit?: number } | undefined;
      if (detail?.error === "diagram_too_large") {
        setError(i18n.t("editor.diagramTooLarge", { limit: (detail.limit ?? 0).toLocaleString(i18n.language) }));
      }
      // Still pending (it was never cleared), so the next flush or edit retries it.
    } finally {
      if (inFlightSave.current === save) inFlightSave.current = null;
      const next = pendingSave.current;
      // Send the newest edit that arrived meanwhile (not a failed retry loop:
      // after an error `next` is this same save, so it waits for the next flush).
      if (next && next !== save) void persist(next);
    }
  }, [i18n]);

  useEffect(() => {
    if (!currentDiagram || !projectId) return;
    // Mid-switch: the URL already points to the next diagram while the previous
    // one's state is being replaced — nothing here is a user edit.
    if (currentDiagram.id !== diagramId) return;

    // Prepare content with embedded config
    let contentToSave = diagramCode;

    if (currentDiagram?.diagram_type === "mermaid") {
      // Check if code already has an init block
      const parseResult = configInitBlockManager.parseConfig(diagramCode);

      // If there's already an init block, keep the code as-is
      // Otherwise, embed the config from UI controls
      if (!parseResult.config) {
        // No init block found, embed config from UI controls
        const codeWithoutInit = parseResult.contentWithoutInit;
        contentToSave = configInitBlockManager.embedConfig(
          codeWithoutInit,
          {
            theme: diagramTheme,
            layout: diagramLayout,
            look: diagramLook,
            // Stable per diagram: a random seed changed the content on every
            // recompute, so any unrelated change (description, panel width…)
            // saved a "new" diagram.
            handDrawnSeed:
              diagramLook === "handDrawn" ? seedForDiagram(currentDiagram.id) : undefined,
            fontFamily: diagramFontFamily || undefined,
            fontSize: diagramFontSize
              ? parseInt(diagramFontSize)
              : undefined,
            curve: diagramCurve || undefined,
          },
        );
      }
      // If init block exists, use the code as-is (user may have edited it manually)
    } else if (currentDiagram?.diagram_type === "plantuml") {
      // Check if code already has a theme directive
      const parseResult = plantUMLConfigManager.parseTheme(diagramCode);

      // If there's already a theme directive, keep the code as-is
      // Otherwise, embed the theme from UI controls
      if (!parseResult.config) {
        // No theme directive found, embed theme from UI controls
        const codeWithoutTheme = parseResult.contentWithoutTheme;
        contentToSave = plantUMLConfigManager.embedTheme(codeWithoutTheme, {
          theme: plantUMLTheme || undefined,
        });
      }
      // If theme directive exists, use the code as-is (user may have edited it manually)
    } else if (currentDiagram?.diagram_type === "d2") {
      // For D2, embed theme via vars block
      const parseResult = d2ConfigManager.parseTheme(diagramCode);
      if (!parseResult.config) {
        // No theme block found, embed theme from UI controls
        const codeWithoutTheme = parseResult.contentWithoutTheme;
        contentToSave = d2ConfigManager.embedTheme(codeWithoutTheme, {
          themeId: d2ThemeId || undefined,
        });
      }
      // If vars block exists, use the code as-is (user may have edited it manually)
    }

    const updateData: UpdateDiagramRequest = {
      title: diagramTitle,
      content: contentToSave,
      description: diagramDescription,
      config: {
        background_color: backgroundColor,
        background_pattern: backgroundPattern,
      },
      user_preferences: {
        description_pinned: isDescriptionPinned,
        description_font_size: descriptionFontSize,
        description_panel_width: descriptionPanelWidth,
        chat_panel_width: chatPanelWidth,
        preferred_provider: preferredProvider,
        preferred_model: preferredModel,
      },
      folder_id: selectedFolderId,
      viewport_zoom: zoom,
      viewport_x: pan.x,
      viewport_y: pan.y,
    };
    const key = JSON.stringify(updateData);

    if (autosaveBaseline.current?.id !== currentDiagram.id) {
      autosaveBaseline.current = { id: currentDiagram.id, key };
      return;
    }
    if (key === autosaveBaseline.current.key && !inFlightSave.current) {
      // Back to the saved state (e.g. an edit was undone): nothing to save.
      // Not while a save is in flight: that PUT will store the edited version,
      // so the undone state must still be saved after it.
      pendingSave.current = null;
      setSaveStatus((status) => (status === "pending" ? "idle" : status));
      return;
    }

    const save: PendingSave = { id: currentDiagram.id, payload: updateData, key };
    pendingSave.current = save;
    if (!inFlightSave.current) setSaveStatus("pending");
    const debounce = setTimeout(() => void persistDiagram(save), 1500);
    return () => clearTimeout(debounce);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- zoom/pan are saved by the viewport effect (silently); listing them would autosave content on every pan
  }, [
    currentDiagram?.id,
    diagramId,
    diagramCode,
    diagramDescription,
    diagramTitle,
    diagramTheme,
    diagramLayout,
    diagramLook,
    diagramCurve,
    diagramFontFamily,
    diagramFontSize,
    plantUMLTheme,
    d2ThemeId,
    backgroundColor,
    backgroundPattern,
    selectedFolderId,
    isDescriptionPinned,
    descriptionFontSize,
    descriptionPanelWidth,
    chatPanelWidth,
    preferredProvider,
    preferredModel,
  ]);

  // Flush a pending save when the URL moves to another diagram or the editor
  // unmounts (navigating away inside the app).
  useEffect(() => {
    return () => {
      const save = pendingSave.current;
      if (save) void persistDiagram(save);
    };
  }, [diagramId, persistDiagram]);

  // Before publishing: send the pending edit now instead of waiting for the debounce.
  const flushPendingSave = useCallback(async () => {
    const save = pendingSave.current;
    if (save && !inFlightSave.current) await persistDiagram(save);
  }, [persistDiagram]);

  const retrySave = useCallback(async () => {
    const save = pendingSave.current;
    if (save) await persistDiagram(save);
  }, [persistDiagram]);

  // Ctrl/⌘+S anywhere in the editor (code, description, title) saves right away
  // instead of opening the browser's "Save page" dialog.
  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      void flushPendingSave();
    };
    document.addEventListener("keydown", handleSaveShortcut);
    return () => document.removeEventListener("keydown", handleSaveShortcut);
  }, [flushPendingSave]);

  // Tab hidden / closing: flush now; warn before unload if something is pending.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden" && pendingSave.current) {
        void persistDiagram(pendingSave.current);
      }
    };
    const handlePageHide = () => {
      // Pending includes a save whose PUT is in flight: the page is going away
      // and that request may be cancelled, so resend it with keepalive.
      const save = pendingSave.current ?? inFlightSave.current;
      if (!save) return;
      // Only a confirmed response clears it: if the request fails (quota, network)
      // and the page is restored from the back/forward cache, it is still pending.
      void api.updateDiagramOnUnload(save.id, save.payload)?.then((ok) => {
        if (ok && pendingSave.current === save) pendingSave.current = null;
      });
    };
    // Restored from the back/forward cache with unconfirmed edits: retry them.
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && pendingSave.current) void persistDiagram(pendingSave.current);
    };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!pendingSave.current && !inFlightSave.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [persistDiagram]);

  // Parse config from content when user manually edits Mermaid code with init block
  useEffect(() => {
    if (!currentDiagram || currentDiagram.diagram_type !== "mermaid") return;

    // Skip if we're updating from UI controls
    if (isUpdatingFromUI.current) {
      isUpdatingFromUI.current = false;
      return;
    }

    // Parse config from diagram code
    const parseResult = configInitBlockManager.parseConfig(diagramCode);

    if (parseResult.config) {
      // Only update if values are different to avoid infinite loops
      if (parseResult.config.theme !== diagramTheme) {
        setDiagramTheme(parseResult.config.theme);
      }
      if (parseResult.config.layout !== diagramLayout) {
        setDiagramLayout(parseResult.config.layout);
      }
      if (parseResult.config.look !== diagramLook) {
        setDiagramLook(parseResult.config.look);
      }
      if (
        parseResult.config.fontFamily &&
        parseResult.config.fontFamily !== diagramFontFamily
      ) {
        setDiagramFontFamily(parseResult.config.fontFamily);
      }
      if (
        parseResult.config.fontSize &&
        parseResult.config.fontSize.toString() !== diagramFontSize
      ) {
        setDiagramFontSize(parseResult.config.fontSize.toString());
      }
      if (
        parseResult.config.curve &&
        parseResult.config.curve !== diagramCurve
      ) {
        setDiagramCurve(parseResult.config.curve);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- code -> controls only: rerunning on control changes would revert them from the old code
  }, [diagramCode]);

  // Parse theme from content when user manually edits PlantUML code with theme directive
  useEffect(() => {
    if (!currentDiagram || currentDiagram.diagram_type !== "plantuml") return;

    // Skip if we're updating from UI controls
    if (isUpdatingFromUI.current) {
      isUpdatingFromUI.current = false;
      return;
    }

    // Parse theme from diagram code
    const parseResult = plantUMLConfigManager.parseTheme(diagramCode);

    if (parseResult.config?.theme) {
      // Only update if value is different to avoid infinite loops
      if (parseResult.config.theme !== plantUMLTheme) {
        setPlantUMLTheme(parseResult.config.theme);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- code -> controls only: rerunning on control changes would revert them from the old code
  }, [diagramCode]);

  // Parse theme from content when user manually edits D2 code with vars block
  useEffect(() => {
    if (!currentDiagram || currentDiagram.diagram_type !== "d2") return;

    // Skip if we're updating from UI controls
    if (isUpdatingFromUI.current) {
      isUpdatingFromUI.current = false;
      return;
    }

    // Parse theme from diagram code
    const parseResult = d2ConfigManager.parseTheme(diagramCode);

    if (parseResult.config?.themeId !== undefined) {
      if (parseResult.config.themeId !== d2ThemeId) {
        setD2ThemeId(parseResult.config.themeId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- code -> controls only: rerunning on control changes would revert them from the old code
  }, [diagramCode]);

  // Update init block in code when UI controls change (for Mermaid diagrams)
  useEffect(() => {
    if (!currentDiagram || currentDiagram.diagram_type !== "mermaid") return;

    // Parse current code to get content without init block
    const parseResult = configInitBlockManager.parseConfig(diagramCode);
    const codeWithoutInit = parseResult.contentWithoutInit;

    // Create new config from UI controls
    const newConfig = {
      theme: diagramTheme,
      layout: diagramLayout,
      look: diagramLook,
      handDrawnSeed:
        diagramLook === "handDrawn"
          ? Math.floor(Math.random() * 1000)
          : undefined,
      fontFamily: diagramFontFamily || undefined,
      fontSize: diagramFontSize ? parseInt(diagramFontSize) : undefined,
      curve: diagramCurve || undefined,
    };

    // Embed new config in code
    const updatedCode = configInitBlockManager.embedConfig(
      codeWithoutInit,
      newConfig,
    );

    // Only update if the code actually changed
    if (updatedCode !== diagramCode) {
      isUpdatingFromUI.current = true;
      setDiagramCode(updatedCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controls -> code only: rerunning on every keystroke would rewrite the user's init block
  }, [
    diagramTheme,
    diagramLayout,
    diagramLook,
    diagramFontFamily,
    diagramFontSize,
    diagramCurve,
    currentDiagram,
  ]);

  // Update theme directive in code when UI controls change (for PlantUML diagrams)
  useEffect(() => {
    if (!currentDiagram || currentDiagram.diagram_type !== "plantuml") return;

    // Parse current code to get content without theme directive
    const parseResult = plantUMLConfigManager.parseTheme(diagramCode);
    const codeWithoutTheme = parseResult.contentWithoutTheme;

    // Create new config from UI controls
    const newConfig = {
      theme: plantUMLTheme || undefined,
    };

    // Embed new theme in code
    const updatedCode = plantUMLConfigManager.embedTheme(
      codeWithoutTheme,
      newConfig,
    );

    // Only update if the code actually changed
    if (updatedCode !== diagramCode) {
      isUpdatingFromUI.current = true;
      setDiagramCode(updatedCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controls -> code only: rerunning on every keystroke would rewrite the user's theme directive
  }, [plantUMLTheme, currentDiagram]);

  // Update vars block in code when UI controls change (for D2 diagrams)
  useEffect(() => {
    if (!currentDiagram || currentDiagram.diagram_type !== "d2") return;

    // Parse current code to get content without theme block
    const parseResult = d2ConfigManager.parseTheme(diagramCode);
    const codeWithoutTheme = parseResult.contentWithoutTheme;

    // Embed new theme in code
    const updatedCode = d2ConfigManager.embedTheme(codeWithoutTheme, {
      themeId: d2ThemeId || undefined,
    });

    // Only update if the code actually changed
    if (updatedCode !== diagramCode) {
      isUpdatingFromUI.current = true;
      setDiagramCode(updatedCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controls -> code only: rerunning on every keystroke would rewrite the user's vars block
  }, [d2ThemeId, currentDiagram]);

  // Separate effect for viewport changes (zoom/pan) - saves less frequently.
  // Same baseline rule as the content autosave: restoring a diagram's saved
  // viewport on load creates a new `pan` object but is not a change, so the
  // first values seen for each diagram are the baseline and are never written.
  const viewportBaseline = useRef<{ id: string; key: string } | null>(null);
  const currentDiagramId = currentDiagram?.id;
  useEffect(() => {
    if (!currentDiagramId || !projectId) return;
    if (currentDiagramId !== diagramId) return; // mid-switch

    const viewport = { viewport_zoom: zoom, viewport_x: pan.x, viewport_y: pan.y };
    const key = JSON.stringify(viewport);
    if (viewportBaseline.current?.id !== currentDiagramId) {
      viewportBaseline.current = { id: currentDiagramId, key };
      return;
    }
    if (key === viewportBaseline.current.key) return;

    const diagramToSave = currentDiagramId;
    const saveViewport = async () => {
      try {
        await api.updateDiagram(diagramToSave, viewport);
        if (viewportBaseline.current?.id === diagramToSave) {
          viewportBaseline.current = { id: diagramToSave, key };
        }
      } catch (err) {
        console.error("Error saving viewport:", err);
      }
    };

    // Longer debounce for viewport changes (only save after user stops moving for 1 second).
    // Silent on purpose: panning/zooming is not an edit, so no "Saved" badge.
    const debounce = setTimeout(saveViewport, 1000);
    return () => clearTimeout(debounce);
  }, [zoom, pan, currentDiagramId, diagramId, projectId]);

  const handleNewDiagram = (folderId: string | null = null) => {
    setNewDiagramName("");
    setNewDiagramFolderId(folderId);
    setIsFirstDiagram(false); // Always false when manually creating a diagram
    setShowNewDiagramModal(true);
  };

  const handleCreateDiagram = async () => {
    if (!projectId || !newDiagramName.trim()) return;

    try {
      setCreatingDiagram(true);

      // Define default content based on diagram type
      let defaultContent: string;
      if (newDiagramType === "mermaid") {
        defaultContent = "graph TD\n  A[Start] --> B[End]";
      } else if (newDiagramType === "d2") {
        defaultContent = "x -> y: hello world";
      } else if (newDiagramType === "dbml") {
        defaultContent =
          "Table users {\n  id integer [primary key]\n  username varchar\n  email varchar\n  created_at timestamp\n}\n\nTable posts {\n  id integer [primary key]\n  title varchar\n  body text\n  user_id integer\n  created_at timestamp\n}\n\nRef: posts.user_id > users.id";
      } else if (newDiagramType === "freehand") {
        defaultContent = JSON.stringify({
          version: 1,
          elements: [],
          viewport: { zoom: 1, scrollX: 0, scrollY: 0 },
          background: "#ffffff",
        });
      } else {
        defaultContent =
          "@startuml\nAlice -> Bob: Hello\nBob -> Alice: Hi!\n@enduml";
      }

      const createData: CreateDiagramRequest = {
        title: newDiagramName,
        content: defaultContent,
        description: "",
        diagram_type: newDiagramType,
        folder_id: newDiagramFolderId,
        // Set default background pattern to grid for Mermaid diagrams
        config:
          newDiagramType === "mermaid"
            ? {
                background_color: "#ffffff",
                background_pattern: "grid",
              }
            : undefined,
      };

      const created = await api.createDiagram(projectId, createData);

      // Reset all editor state for the new diagram
      setShowDescriptionView(false);
      setIsDescriptionPinned(false);
      setShowFloatingSidebar(false);
      setShowAppearanceEditor(false);
      setShowChatPanel(false);
      setShowCodeView(false);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setDiagramDescription("");
      setBackgroundColor("#ffffff");
      setBackgroundPattern(newDiagramType === "mermaid" ? "grid" : "plain");
      setPreferredProvider(null);
      setPreferredModel(null);
      setDescriptionFontSize(14);
      setDescriptionPanelWidth(384);
      setSaveStatus("idle");
      setLastSavedTime(null);
      setError(null);

      // Set current diagram and navigate
      setCurrentDiagram(created);
      setDiagramCode(created.content);
      setDiagramDescription(created.description || "");
      setDiagramTitle(created.title);
      setSelectedFolderId(created.folder_id || null);
      setActiveTab("code");

      // Close modal and reload project
      setShowNewDiagramModal(false);
      setNewDiagramName("");
      setNewDiagramFolderId(null);
      setNewDiagramType("mermaid"); // Reset to default
      setIsFirstDiagram(false); // Reset first diagram state

      await loadProject();
      navigate(`/projects/${projectId}/diagrams/${created.id}`, {
        replace: true,
      });
    } catch (err: unknown) {
      console.error("Error creating diagram:", err);
      const limitDetail = resourceLimitDetail(err);
      if (limitDetail) {
        setShowNewDiagramModal(false);
        setUpgradePlan({
          resourceType: limitDetail.resource_type,
          currentUsage: limitDetail.current_usage,
          limit: limitDetail.limit,
          publicCounts: limitDetail.public_counts,
        });
      } else {
        setError(t("editor.createDiagramError"));
      }
    } finally {
      setCreatingDiagram(false);
    }
  };

  // Zoom handlers
  const handleZoomIn = () => {
    setZoom((prev) => prev + 0.1); // Sin límite máximo
  };

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(prev - 0.1, 0.1)); // Mínimo 10%
  };

  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Inline editing handlers
  const handleStartEditDiagramTitle = () => {
    setEditingDiagramTitle(diagramTitle);
    setIsEditingDiagramTitle(true);
  };

  // Focus title input when editing starts
  useEffect(() => {
    if (isEditingDiagramTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingDiagramTitle]);

  const handleSaveDiagramTitle = async () => {
    if (!editingDiagramTitle.trim() || !currentDiagram) {
      setIsEditingDiagramTitle(false);
      return;
    }

    const newTitle = editingDiagramTitle.trim();
    if (newTitle === diagramTitle) {
      setIsEditingDiagramTitle(false);
      return;
    }

    try {
      setDiagramTitle(newTitle);
      setIsEditingDiagramTitle(false);

      // Guardar en el backend
      await api.updateDiagram(currentDiagram.id, { title: newTitle });

      // Actualizar en el proyecto
      if (project) {
        const updatedProject = { ...project };
        const updateDiagramInList = (diagrams: Diagram[]) => {
          return diagrams.map((d) =>
            d.id === currentDiagram.id ? { ...d, title: newTitle } : d,
          );
        };

        updatedProject.diagrams = updateDiagramInList(updatedProject.diagrams);
        updatedProject.folders = updatedProject.folders.map((folder) => ({
          ...folder,
          diagrams: updateDiagramInList(folder.diagrams),
        }));

        setProject(updatedProject);
      }
    } catch (err) {
      console.error("Error updating diagram title:", err);
      setDiagramTitle(diagramTitle); // Revertir en caso de error
    }
  };

  const handleCancelEditDiagramTitle = () => {
    setIsEditingDiagramTitle(false);
    setEditingDiagramTitle("");
  };

  // Generate description with AI
  const handleGenerateDescription = async () => {
    if (!validateAIConfiguration()) return;

    if (!diagramCode.trim()) {
      setError(t("ai.generate.error"));
      return;
    }

    setGeneratingDescription(true);
    try {
      const response = await api.generateDescription({
        diagram_code: diagramCode,
        diagram_type: currentDiagram?.diagram_type || "mermaid",
        language: user?.language || "es",
        ...(preferredProvider ? { provider: preferredProvider as AIProviderType } : {}),
      });

      // Store generated description and show confirmation modal
      setGeneratedDescription(response.description);
      setShowDescriptionConfirmModal(true);
    } catch (error: unknown) {
      if (apiErrorStatus(error) === 404) {
        setError(t("ai.messages.noProvidersError"));
      } else {
        setError(apiErrorMessage(error) || t("ai.generate.error"));
      }
    } finally {
      setGeneratingDescription(false);
    }
  };

  const handleAcceptDescription = () => {
    // Saved by the autosave queue like any edit (a separate PUT here raced it
    // and its failure was silent).
    setDiagramDescription(generatedDescription);
    setShowDescriptionConfirmModal(false);
    setGeneratedDescription("");
  };

  const handleRejectDescription = () => {
    setShowDescriptionConfirmModal(false);
    setGeneratedDescription("");
    setRefineInput("");
  };

  const handleRefineDescription = async () => {
    if (!refineInput.trim()) return;

    setRefining(true);
    try {
      const response = await api.refineDescription({
        diagram_code: diagramCode,
        diagram_type: currentDiagram?.diagram_type || "mermaid",
        current_description: generatedDescription,
        refinement_request: refineInput.trim(),
        language: user?.language || "es",
        ...(preferredProvider ? { provider: preferredProvider as AIProviderType } : {}),
      });
      setGeneratedDescription(response.description);
      setRefineInput("");
    } catch (error: unknown) {
      setError(apiErrorMessage(error) || t("ai.generate.error"));
    } finally {
      setRefining(false);
    }
  };

  // Copy diagram code to clipboard
  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(diagramCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch (err) {
      console.error("Error copying code:", err);
    }
  };

  // Improve diagram with AI
  // Applying an AI proposal goes through the autosave queue (its own PUT raced
  // the autosave and stored the code without the embedded theme config), and can
  // be undone from the toast for a few seconds.
  const [appliedUndo, setAppliedUndo] = useState<{ previous: string } | null>(null);
  const handleImproveAccept = (improvedCode: string) => {
    if (improvedCode === diagramCode) return;
    setAppliedUndo({ previous: diagramCode });
    setDiagramCode(improvedCode);
  };
  useEffect(() => {
    if (!appliedUndo) return;
    const timeout = setTimeout(() => setAppliedUndo(null), 8000);
    return () => clearTimeout(timeout);
  }, [appliedUndo]);
  useEffect(() => {
    setAppliedUndo(null);
    setDescriptionEditing(false);
  }, [diagramId]);

  // Ajustar diagrama a pantalla
  const handleFitToScreen = () => {
    // Freehand diagrams have no SVG to measure: the canvas fits its own content
    if (currentDiagram?.diagram_type === "freehand") {
      freehandHandleRef.current?.fitToContent();
      return;
    }

    if (!mermaidRef.current || !containerRef.current) return;

    const diagramElement = mermaidRef.current.querySelector("svg");
    const containerElement = containerRef.current;
    if (!diagramElement) return;

    // Obtener dimensiones del diagrama y contenedor
    const diagramRect = diagramElement.getBoundingClientRect();
    const containerRect = containerElement.getBoundingClientRect();

    // Guard against zero-dimension diagrams (e.g. SVG not yet rendered)
    if (
      diagramRect.width <= 0 ||
      diagramRect.height <= 0 ||
      containerRect.width <= 0 ||
      containerRect.height <= 0
    ) {
      return;
    }

    const scaleX = (containerRect.width * 0.9) / diagramRect.width;
    const scaleY = (containerRect.height * 0.9) / diagramRect.height;
    const newZoom = Math.max(0.1, Math.min(scaleX, scaleY) * zoom);

    // Guard against Infinity/NaN from edge cases
    if (!isFinite(newZoom) || newZoom <= 0) {
      return;
    }

    const diagramCenterX = diagramRect.left + diagramRect.width / 2;
    const diagramCenterY = diagramRect.top + diagramRect.height / 2;
    const containerCenterX = containerRect.left + containerRect.width / 2;
    const containerCenterY = containerRect.top + containerRect.height / 2;
    const baseOffsetX = (diagramCenterX - containerCenterX - pan.x) / zoom;
    const baseOffsetY = (diagramCenterY - containerCenterY - pan.y) / zoom;

    setZoom(newZoom);
    setPan({ x: -baseOffsetX * newZoom, y: -baseOffsetY * newZoom });
  };

  // Track if initial load is complete (to avoid fit-to-screen overriding restored viewport)
  const initialLoadComplete = useRef(false);

  // Mark initial load as complete after diagram loads
  useEffect(() => {
    if (currentDiagram && !initialLoadComplete.current) {
      // Wait for render to complete before marking as loaded
      const timer = setTimeout(() => {
        initialLoadComplete.current = true;
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [currentDiagram]);

  // Ajustar diagrama cuando se abre/cierra el panel de descripción
  // Only after initial load to preserve restored viewport
  useEffect(() => {
    if (!initialLoadComplete.current) return;
    const timer = setTimeout(() => {
      handleFitToScreen();
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refit only when the description panel opens or closes
  }, [showDescriptionView]);

  // Fix diagram handlers
  const handleFixSuccess = (response: FixDiagramResponse) => {
    setFixResult(response);
    setFixError(null);
    setShowFixDiffModal(true);
  };

  const handleFixError = (error: string) => {
    setFixError(error);
    setFixResult(null);
    // Show error notification for 5 seconds
    setTimeout(() => setFixError(null), 5000);
  };

  const handleApplyFix = () => {
    if (fixResult) {
      // Apply the corrected code
      setDiagramCode(fixResult.corrected_code);
      setShowFixDiffModal(false);
      setFixResult(null);
    }
  };

  const handleCancelFix = () => {
    setShowFixDiffModal(false);
    setFixResult(null);
  };

  // Conversion handlers
  // Conversion errors as a user-facing string: `detail` can be an object (e.g. a plan
  // limit payload), which React can't render, so only known shapes are mapped.
  const conversionErrorMessage = (err: unknown, fallbackKey: string): string => {
    const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
    if (detail && typeof detail === "object") {
      const payload = detail as { error?: string; current_usage?: number; current?: number; limit?: number };
      if (payload.error === "resource_limit_exceeded") {
        return t("conversion.limitError", { current: payload.current_usage ?? payload.current, limit: payload.limit });
      }
    }
    if (typeof detail === "string" && detail.trim()) return detail;
    return t(fallbackKey);
  };

  // Freehand sketch -> diagram: the dialog picks the part (selection or everything),
  // the target and the method (exact, or AI from a picture of that part); the result
  // becomes a new diagram next to the sketch.
  const [sketchConversion, setSketchConversion] = useState<{ elements: FreehandElement[]; selectedIds: string[] } | null>(null);
  const openSketchConversion = (ids?: string[]) => {
    setShowConvertMenu(false);
    const handle = freehandHandleRef.current;
    let elements = handle?.getElements();
    if (!elements) {
      try { elements = (JSON.parse(diagramCode) as { elements?: FreehandElement[] }).elements ?? []; } catch { elements = []; }
    }
    setSketchConversion({ elements, selectedIds: ids ?? handle?.getSelectedIds() ?? [] });
  };
  const renderSketchPng = useCallback(
    (ids: string[] | null, maxSide: number) =>
      freehandHandleRef.current?.exportPng({ scale: 2, transparent: false, ids: ids ?? undefined, maxSide }) ?? Promise.resolve(null),
    [],
  );
  const createFromSketch = async (code: string, target: "mermaid" | "plantuml" | "d2") => {
    if (!currentDiagram || !projectId) return;
    const label = { mermaid: "Mermaid", plantuml: "PlantUML", d2: "D2" }[target];
    try {
      const created = await api.createDiagram(projectId, {
        title: `${diagramTitle} (${label})`.slice(0, 100),
        content: code,
        diagram_type: target,
        description: diagramDescription || undefined,
        folder_id: selectedFolderId,
      });
      const fresh = await api.getProject(projectId);
      setProject(fresh);
      setSketchConversion(null);
      fitOnNextRender.current = true;
      navigate(`/projects/${projectId}/diagrams/${created.id}`);
    } catch (err) {
      console.error("Error converting sketch:", err);
      setError(conversionErrorMessage(err, "conversion.sketchError"));
    }
  };

  const handleConvertDiagram = async (targetType: string) => {
    setShowConvertMenu(false);
    if (!validateAIConfiguration()) return;

    const sourceType = currentDiagram?.diagram_type || "mermaid";
    if (sourceType === targetType) return;

    setIsConverting(true);
    try {
      const language = localStorage.getItem("language") || "es";
      const result = await api.convertDiagram({
        diagram_code: diagramCode,
        source_type: sourceType,
        target_type: targetType,
        ...(conversionProvider
          ? { provider: conversionProvider as AIProviderType }
          : {}),
        ...(conversionModel ? { model: conversionModel } : {}),
        language,
      });
      setConversionResult(result);
      setShowConversionModal(true);
    } catch (err: unknown) {
      setFixError(conversionErrorMessage(err, "conversion.error"));
      setTimeout(() => setFixError(null), 5000);
    } finally {
      setIsConverting(false);
    }
  };

  const handleApplyConversion = async () => {
    if (!conversionResult || !currentDiagram || !projectId) return;

    try {
      // Update the diagram with new content and type
      await api.updateDiagram(currentDiagram.id, {
        content: conversionResult.converted_code,
        diagram_type: conversionResult.target_type,
      });

      // Update local editor and explorer state so the new diagram type and icon are immediate.
      const updatedDiagram = {
        ...currentDiagram,
        content: conversionResult.converted_code,
        diagram_type: conversionResult.target_type,
      };
      setDiagramCode(conversionResult.converted_code);
      setCurrentDiagram(updatedDiagram);
      // Re-center the diagram once the converted content has been rendered.
      fitOnNextRender.current = true;
      setProject((previousProject) => {
        if (!previousProject) return previousProject;

        const updateDiagramType = (diagram: Diagram) =>
          diagram.id === currentDiagram.id ? updatedDiagram : diagram;

        return {
          ...previousProject,
          diagrams: previousProject.diagrams.map(updateDiagramType),
          folders: previousProject.folders.map((folder) => ({
            ...folder,
            diagrams: folder.diagrams.map(updateDiagramType),
          })),
        };
      });

      setShowConversionModal(false);
      setConversionResult(null);
    } catch (err: unknown) {
      console.error("Error applying conversion:", err);
      setFixError(conversionErrorMessage(err, "conversion.applyError"));
      setTimeout(() => setFixError(null), 5000);
    }
  };

  const handleCancelConversion = () => {
    setShowConversionModal(false);
    setConversionResult(null);
  };

  // Pan handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsPanning(true);
    setStartPan({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    setPan({
      x: e.clientX - startPan.x,
      y: e.clientY - startPan.y,
    });
  };

  const handleMouseUp = async () => {
    if (isPanning && currentDiagram && projectId) {
      // Save viewport immediately when panning stops
      try {
        await api.updateDiagram(currentDiagram.id, {
          viewport_zoom: zoom,
          viewport_x: pan.x,
          viewport_y: pan.y,
        });
      } catch (err) {
        console.error("Error saving viewport on pan end:", err);
      }
    }
    setIsPanning(false);
  };

  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.05 : 0.05;
    setZoom((prev) => Math.max(0.1, prev + delta)); // Sin límite máximo, mínimo 10%
  };
  // Native non-passive listener: React's onWheel can't preventDefault (page would scroll).
  useNonPassiveWheel(
    containerRef,
    activeTab === "code" && !isFreehandDiagram ? handleWheel : null,
    currentDiagram?.id,
  );

  // Export functions
  const buildExportData = (): DiagramExportData => {
    const svgElement = mermaidRef.current?.querySelector("svg") as SVGElement | null;
    const diagramType = (currentDiagram?.diagram_type || "mermaid") as
      | "mermaid"
      | "plantuml"
      | "dbml";

    // Resolve folder name from project folders
    let folderName: string | undefined;
    if (selectedFolderId && project?.folders) {
      const folder = project.folders.find((f) => f.id === selectedFolderId);
      if (folder) {
        folderName = folder.name;
      }
    }

    const metadata: ExportMetadata | undefined =
      project
        ? {
            projectName: project.name,
            folderName,
            diagramName: diagramTitle,
            authorName: user?.full_name || user?.email || "",
          }
        : undefined;

    return {
      svgElement,
      diagramCode,
      diagramType,
      description: diagramDescription || undefined,
      metadata,
    };
  };

  const handleExportPNG = async () => {
    try {
      setExportingFormat('png');
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      // Freehand sketches render themselves (optionally without background)
      if (isFreehandDiagram) {
        const blob = await freehandHandleRef.current?.exportPng({
          scale: pngScale,
          transparent: !!exportOptions.transparentBackground,
        });
        if (!blob) throw new Error("Canvas produced empty PNG blob");
        downloadBlob(blob, `${diagramTitle.replace(/\s+/g, "_")}.png`);
        setExportingFormat(null);
        setShowExportModal(false);
        return;
      }

      const data = buildExportData();
      const options: ExportOptions = {
        includeDescription: exportOptions.includeDescription,
        includeProjectInfo: exportOptions.includeProjectInfo,
      };

      // Build content for html2canvas capture
      const exportContainer = document.createElement("div");
      exportContainer.style.position = "absolute";
      exportContainer.style.left = "-9999px";
      exportContainer.style.top = "0";
      exportContainer.style.padding = "40px";
      exportContainer.style.backgroundColor = "white";
      exportContainer.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      exportContainer.style.color = "#1f2937";

      // Set width based on diagram
      const svgWidth = data.svgElement?.getBoundingClientRect().width || 800;
      exportContainer.style.width = `${Math.max(svgWidth + 80, 600)}px`;

      const { MetadataHeader } = await import("../utils/metadataHeader");
      const metadataHeader = new MetadataHeader();

      // Section 1: Always show diagram title; full metadata header only if checkbox is on
      if (options.includeProjectInfo && data.metadata) {
        const headerElement = metadataHeader.createDOMElement(data.metadata);
        headerElement.style.marginBottom = "20px";
        exportContainer.appendChild(headerElement);
      } else {
        const titleElement = metadataHeader.createTitleElement(diagramTitle);
        titleElement.style.marginBottom = "20px";
        exportContainer.appendChild(titleElement);
      }

      // Section 2: Diagram SVG (clone with inline styles preserved)
      if (data.svgElement) {
        const diagramWrapper = document.createElement("div");
        diagramWrapper.style.textAlign = "center";
        diagramWrapper.style.marginBottom = "20px";

        const clonedSvg = data.svgElement.cloneNode(true) as SVGElement;
        clonedSvg.style.maxWidth = "100%";
        clonedSvg.style.height = "auto";
        clonedSvg.style.display = "block";
        clonedSvg.style.margin = "0 auto";

        // Copy <style> elements from original SVG to clone (critical for Mermaid)
        const sourceStyles = data.svgElement.querySelectorAll("style");
        const cloneStyles = clonedSvg.querySelectorAll("style");
        if (sourceStyles.length > 0 && cloneStyles.length === 0) {
          sourceStyles.forEach((styleEl) => {
            clonedSvg.insertBefore(styleEl.cloneNode(true), clonedSvg.firstChild);
          });
        }

        diagramWrapper.appendChild(clonedSvg);
        exportContainer.appendChild(diagramWrapper);
      }

      // Section 3: Description (rendered Markdown) if requested
      if (options.includeDescription && data.description?.trim()) {
        const { DescriptionRenderer } = await import("../utils/descriptionRenderer");
        const renderer = new DescriptionRenderer();
        const descriptionElement = renderer.render(data.description);
        descriptionElement.style.borderTop = "1px solid #e5e7eb";
        descriptionElement.style.paddingTop = "16px";
        descriptionElement.style.marginTop = "10px";
        exportContainer.appendChild(descriptionElement);
      }

      // Section 4: Footer
      const footerElement = metadataHeader.createFooterElement();
      exportContainer.appendChild(footerElement);

      document.body.appendChild(exportContainer);

      // Loaded on demand: html2canvas is only needed when exporting.
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(exportContainer, {
        backgroundColor: "#ffffff",
        scale: pngScale,
        useCORS: true,
        allowTaint: true,
        logging: false,
      });

      document.body.removeChild(exportContainer);

      // Cap output dimensions so very large diagrams don't produce
      // pathologically heavy PNGs (file size grows with pixel area).
      const MAX_PNG_DIM = 8192;
      let outputCanvas: HTMLCanvasElement = canvas;
      if (canvas.width > MAX_PNG_DIM || canvas.height > MAX_PNG_DIM) {
        const ratio = Math.min(MAX_PNG_DIM / canvas.width, MAX_PNG_DIM / canvas.height);
        const resized = document.createElement("canvas");
        resized.width = Math.max(1, Math.round(canvas.width * ratio));
        resized.height = Math.max(1, Math.round(canvas.height * ratio));
        const ctx = resized.getContext("2d");
        if (ctx) {
          ctx.drawImage(canvas, 0, 0, resized.width, resized.height);
          outputCanvas = resized;
        }
      }

      // Download via Blob URL — avoids the base64 data-URL overhead (+33%)
      // and the memory spike of encoding huge PNGs to data URLs.
      const blob = await new Promise<Blob | null>((resolve) =>
        outputCanvas.toBlob(resolve, "image/png"),
      );
      if (!blob) {
        throw new Error("Canvas produced empty PNG blob");
      }
      downloadBlob(blob, `${diagramTitle.replace(/\s+/g, "_")}.png`);

      setShowExportModal(false);
    } catch (err) {
      console.error("Error exporting PNG:", err);
      setError(t(EXPORT_ERROR_KEYS.PNG_FAILED));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportPDF = async () => {
    setExportingFormat('pdf');
    // Double rAF ensures React paints the spinner before heavy work starts
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      const data = buildExportData();
      const options: ExportOptions = {
        includeDescription: exportOptions.includeDescription,
        includeProjectInfo: exportOptions.includeProjectInfo,
      };

      const { PDFGenerator: PDFGen } = await import("../utils/pdfGenerator");
      const pdfGenerator = new PDFGen();
      await pdfGenerator.generate(data, options);

      setShowExportModal(false);
    } catch (err) {
      console.error("Error exporting PDF:", err);
      const errorKey =
        err instanceof Error && err.message === EXPORT_ERROR_KEYS.TIMEOUT
          ? EXPORT_ERROR_KEYS.TIMEOUT
          : EXPORT_ERROR_KEYS.PDF_FAILED;
      setError(t(errorKey));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportMarkdown = () => {
    try {
      setExportingFormat('markdown');
      const data = buildExportData();
      const options: ExportOptions = {
        includeDescription: exportOptions.includeDescription,
        includeProjectInfo: exportOptions.includeProjectInfo,
      };

      const markdownExporter = new MarkdownExporter();
      markdownExporter.export(data, options);

      setShowExportModal(false);
    } catch (err) {
      console.error("Error exporting Markdown:", err);
      setError(t(EXPORT_ERROR_KEYS.DOWNLOAD_FAILED));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportSVG = () => {
    try {
      setExportingFormat('svg');
      const data = buildExportData();

      const svgExporter = new SvgExporter();
      svgExporter.export(data.svgElement, diagramTitle);

      setShowExportModal(false);
    } catch (err) {
      console.error("Error exporting SVG:", err);
      setError(t(EXPORT_ERROR_KEYS.SVG_FAILED));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadSource = () => {
    const diagramTypeValue = currentDiagram?.diagram_type;
    const extension =
      diagramTypeValue === "plantuml"
        ? ".puml"
        : diagramTypeValue === "d2"
          ? ".d2"
          : diagramTypeValue === "dbml"
            ? ".dbml"
            : diagramTypeValue === "freehand"
              ? ".freehand.json"
              : ".mmd";
    const mimeType = "text/plain;charset=utf-8";
    const filename = `${diagramTitle.replace(/\s+/g, "_")}${extension}`;

    downloadBlob(new Blob([diagramCode], { type: mimeType }), filename);
    setShowExportModal(false);
  };

  // After an import, reload the tree in place (no skeleton) and open the folders that received diagrams
  // A file dropped outside a drop zone (canvas, editor…) would make the browser open
  // it and leave the editor. Zones that accept files call preventDefault themselves.
  useEffect(() => {
    const isFileDrag = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onDragOver = (e: DragEvent) => {
      if (!isFileDrag(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    const onDrop = (e: DragEvent) => {
      if (isFileDrag(e) && !e.defaultPrevented) e.preventDefault();
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  const handleImported = async (result: ProjectImportResult) => {
    if (!projectId) return;
    try {
      const fresh = await api.getProject(projectId);
      setProject(fresh);
      // Folders are matched by name, case-insensitively, like the server does when
      // it reuses an existing folder — so reused folders open too, not only new ones.
      const names = new Set([...result.folders, result.target_folder ?? ""].map((n) => n.toLowerCase()));
      const touched = new Set(fresh.folders.filter((f) => names.has(f.name.toLowerCase())).map((f) => f.id));
      if (touched.size > 0) setExpandedFolders((prev) => new Set([...prev, ...touched]));
      setShowFloatingSidebar(true);
    } catch (err) {
      console.error("Error refreshing project after import:", err);
    }
  };

  // Folder functions
  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(folderId)) {
        newSet.delete(folderId);
      } else {
        newSet.add(folderId);
      }
      // Persist only explicit user toggles (idempotent, safe under StrictMode re-runs).
      if (projectId) {
        try {
          localStorage.setItem(
            `expandedFolders_${projectId}`,
            JSON.stringify([...newSet]),
          );
        } catch {
          // Storage unavailable — expansion state just won't persist.
        }
      }
      return newSet;
    });
  };

  // Project tree helpers. File-browser operations update the loaded project in place
  // instead of calling loadProject(), which swaps the whole editor for the skeleton
  // and re-hydrates the current diagram.

  /** Folder id holding the diagram, `null` for the project root, `undefined` if not found. */
  const findDiagramLocation = (
    tree: ProjectWithDiagrams,
    diagramId: string,
  ): string | null | undefined => {
    if (tree.diagrams.some((d) => d.id === diagramId)) return null;
    return tree.folders.find((f) => f.diagrams.some((d) => d.id === diagramId))
      ?.id;
  };

  /** Returns a copy of the tree with `transform` applied to every diagram list. */
  const mapDiagramLists = (
    tree: ProjectWithDiagrams,
    transform: (diagrams: Diagram[]) => Diagram[],
  ): ProjectWithDiagrams => ({
    ...tree,
    diagrams: transform(tree.diagrams),
    folders: tree.folders.map((f) => ({ ...f, diagrams: transform(f.diagrams) })),
  });

  const renameDiagram = async (diagramId: string, title: string) => {
    if (!project) return;
    const previous = project;
    const isCurrent = currentDiagram?.id === diagramId;
    const previousTitle = diagramTitle;

    setProject(
      mapDiagramLists(project, (list) =>
        list.map((d) => (d.id === diagramId ? { ...d, title } : d)),
      ),
    );
    if (isCurrent) setDiagramTitle(title);

    try {
      await api.updateDiagram(diagramId, { title });
    } catch (err) {
      console.error("Error renaming diagram:", err);
      setProject(previous);
      if (isCurrent) setDiagramTitle(previousTitle);
      setError(t("fileBrowser.renameError"));
    }
  };

  const moveDiagramToFolder = async (
    diagramId: string,
    targetFolderId: string | null,
  ) => {
    if (!project) return;
    const fromFolderId = findDiagramLocation(project, diagramId);
    if (fromFolderId === undefined || fromFolderId === targetFolderId) return;

    const diagram = [
      ...project.diagrams,
      ...project.folders.flatMap((f) => f.diagrams),
    ].find((d) => d.id === diagramId);
    if (!diagram) return;

    const previous = project;
    const isCurrent = currentDiagram?.id === diagramId;
    const moved = { ...diagram, folder_id: targetFolderId };
    const withoutDiagram = mapDiagramLists(project, (list) =>
      list.filter((d) => d.id !== diagramId),
    );
    setProject({
      ...withoutDiagram,
      diagrams:
        targetFolderId === null
          ? [...withoutDiagram.diagrams, moved]
          : withoutDiagram.diagrams,
      folders: withoutDiagram.folders.map((f) =>
        f.id === targetFolderId ? { ...f, diagrams: [...f.diagrams, moved] } : f,
      ),
    });
    if (targetFolderId) {
      setExpandedFolders((prev) => new Set(prev).add(targetFolderId));
    }
    // Keeps autosave (which sends folder_id) consistent with the new location.
    if (isCurrent) setSelectedFolderId(targetFolderId);

    try {
      await api.updateDiagram(diagramId, { folder_id: targetFolderId });
    } catch (err) {
      console.error("Error moving diagram:", err);
      setProject(previous);
      if (isCurrent) setSelectedFolderId(fromFolderId);
      setError(t("fileBrowser.moveError"));
    }
  };

  const handleCreateFolder = async () => {
    if (!projectId || !newFolderName.trim()) return;

    try {
      setCreatingFolder(true);
      const folder = await api.createFolder(projectId, {
        name: newFolderName.trim(),
        color: newFolderColor,
      });

      setProject((prev) =>
        prev
          ? { ...prev, folders: [...prev.folders, { ...folder, diagrams: [] }] }
          : prev,
      );

      setShowNewFolderModal(false);
      setNewFolderName("");
      setNewFolderColor("#3B82F6");
    } catch (err) {
      console.error("Error creating folder:", err);
      setError(t("fileBrowser.createFolderError"));
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleEditFolder = (folderId: string, currentName: string) => {
    setEditingFolderId(folderId);
    setEditingFolderName(currentName);
  };

  const handleSaveFolderEdit = async () => {
    if (!editingFolderId || !editingFolderName.trim() || !project) return;

    const folderId = editingFolderId;
    const name = editingFolderName.trim();
    const previous = project;

    setProject({
      ...project,
      folders: project.folders.map((f) => (f.id === folderId ? { ...f, name } : f)),
    });
    setEditingFolderId(null);
    setEditingFolderName("");

    try {
      await api.updateFolder(folderId, { name });
    } catch (err) {
      console.error("Error updating folder:", err);
      setProject(previous);
      setError(t("fileBrowser.renameFolderError"));
    }
  };

  const handleCancelFolderEdit = () => {
    setEditingFolderId(null);
    setEditingFolderName("");
  };

  const handleDeleteFolder = (
    folderId: string,
    folderName: string,
    diagramCount: number,
  ) => {
    setDeleteFolderModal({
      isOpen: true,
      folderId,
      folderName,
      diagramCount,
    });
  };

  const confirmDeleteFolder = async (deleteDiagrams: boolean) => {
    const folderId = deleteFolderModal.folderId;
    if (!folderId || !project) return;

    try {
      await api.deleteFolder(folderId, deleteDiagrams);

      const folder = project.folders.find((f) => f.id === folderId);
      const containsCurrent =
        !!currentDiagram &&
        !!folder?.diagrams.some((d) => d.id === currentDiagram.id);

      if (deleteDiagrams && containsCurrent) {
        // The open diagram is gone — the project route reloads everything.
        navigate(`/projects/${projectId}`);
        return;
      }

      setProject({
        ...project,
        folders: project.folders.filter((f) => f.id !== folderId),
        // Without deleteDiagrams the backend moves the folder's diagrams to the root.
        diagrams: deleteDiagrams
          ? project.diagrams
          : [
              ...project.diagrams,
              ...(folder?.diagrams ?? []).map((d) => ({ ...d, folder_id: null })),
            ],
      });
      if (containsCurrent) setSelectedFolderId(null);
    } catch (err) {
      console.error("Error deleting folder:", err);
      setError(t("fileBrowser.deleteFolderError"));
    }
  };

  const handleMoveDiagram = async (diagramId: string, diagramName: string) => {
    setMoveDiagramModal({ isOpen: true, diagramId, diagramName });

    if (allProjects.length === 0) {
      setLoadingProjects(true);
      try {
        setAllProjects(await api.getProjects());
      } catch (err) {
        console.error("Error loading projects for diagram move:", err);
        setError(t("editor.moveDiagramError"));
      } finally {
        setLoadingProjects(false);
      }
    }
  };

  const confirmMoveDiagram = async (targetProjectId: string) => {
    if (!moveDiagramModal.diagramId) return;

    try {
      const movedDiagram = await api.moveDiagram(moveDiagramModal.diagramId, {
        target_project_id: targetProjectId,
      });
      setMoveDiagramModal({ isOpen: false, diagramId: null, diagramName: "" });
      setShowFloatingSidebar(false);
      navigate(`/projects/${movedDiagram.project_id}/diagrams/${movedDiagram.id}`);
    } catch (err) {
      console.error("Error moving diagram to another project:", err);
      setError(t("editor.moveDiagramError"));
      throw err;
    }
  };

  // Starring isn't an edit: it is saved on its own and doesn't touch updated_at.
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const handleToggleFavorite = async (diagramId: string, favorite: boolean) => {
    setFavoriteBusyId(diagramId);
    try {
      await api.setDiagramFavorite(diagramId, favorite);
      const mark = (diagram: Diagram) =>
        diagram.id === diagramId ? { ...diagram, is_favorite: favorite } : diagram;
      setCurrentDiagram((prev) => (prev ? mark(prev) : prev));
      setProject((prev) =>
        prev
          ? {
              ...prev,
              diagrams: prev.diagrams.map(mark),
              folders: prev.folders.map((folder) => ({
                ...folder,
                diagrams: folder.diagrams.map(mark),
              })),
            }
          : prev,
      );
    } catch (err) {
      console.error("Error updating favorite:", err);
      setFixError(t("favorite.error"));
      setTimeout(() => setFixError(null), 5000);
    } finally {
      setFavoriteBusyId(null);
    }
  };

  const handleCloneDiagram = (diagramId: string, diagramName: string) => {
    setCloneDiagramModal({ isOpen: true, diagramId, diagramName });
  };

  const confirmCloneDiagram = async (title: string) => {
    if (!cloneDiagramModal.diagramId) return;

    try {
      const clonedDiagram = await api.duplicateDiagram(cloneDiagramModal.diagramId, { title });
      setCloneDiagramModal({ isOpen: false, diagramId: null, diagramName: "" });
      // The clone opens with a fresh viewport — re-center it to fit the screen.
      fitOnNextRender.current = true;
      navigate(`/projects/${clonedDiagram.project_id}/diagrams/${clonedDiagram.id}`);
    } catch (err) {
      console.error("Error cloning diagram:", err);
      setError(t("editor.duplicateDiagramError"));
      throw err;
    }
  };

  // Delete diagram functions
  const handleDeleteDiagram = (diagramId: string, diagramName: string) => {
    setDeleteDiagramModal({
      isOpen: true,
      diagramId,
      diagramName,
    });
  };

  const confirmDeleteDiagram = async () => {
    const deletedId = deleteDiagramModal.diagramId;
    if (!deletedId || !projectId) return;

    try {
      await api.deleteDiagram(deletedId);
      setDeleteDiagramModal({
        isOpen: false,
        diagramId: null,
        diagramName: "",
      });

      // If the deleted diagram is the current one, the project route reloads everything
      if (deletedId === currentDiagram?.id) {
        navigate(`/projects/${projectId}`);
        return;
      }

      setProject((prev) =>
        prev
          ? mapDiagramLists(prev, (list) => list.filter((d) => d.id !== deletedId))
          : prev,
      );
    } catch (err) {
      console.error("Error deleting diagram:", err);
      setError(t("fileBrowser.deleteDiagramError"));
    }
  };

  // Drag & drop functions
  const handleDragStart = (diagramId: string) => {
    setDraggedDiagramId(diagramId);
  };

  const handleDragOver = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    setDropTargetFolderId(folderId);
  };

  const handleDragLeave = () => {
    setDropTargetFolderId(null);
  };

  const handleDrop = async (
    e: React.DragEvent,
    targetFolderId: string | null,
  ) => {
    e.preventDefault();

    const diagramToMove = draggedDiagramId;
    setDraggedDiagramId(null);
    setDropTargetFolderId(null);
    if (!diagramToMove) return;

    await moveDiagramToFolder(diagramToMove, targetFolderId);
  };

  const handleDragEnd = () => {
    // Fires after a cancelled drag too (dropped outside any target).
    setDraggedDiagramId(null);
    setDropTargetFolderId(null);
  };

  if (loading) {
    return <EditorSkeleton />;
  }

  if (error && !project) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-red-600">{error}</div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-white dark:bg-gray-950 flex flex-col overflow-hidden">
      {/* Unified Toolbar */}
      {!isFullscreen && !isMobile && (
        <div className="flex items-center h-9 px-3 border-b border-gray-200 bg-white dark:bg-gray-950 dark:border-gray-800 shrink-0">
          {/* Left: project name + diagram title */}
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Project name with selector */}
            <div className="relative" ref={projectSelectorRef}>
              <button
                onClick={handleOpenProjectSelector}
                className="text-xs text-gray-500 dark:text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-colors flex items-center gap-1 max-w-[140px]"
                title={project?.name || ""}
              >
                <span className="truncate">{project?.name || t("editor.defaultProjectName")}</span>
                <svg
                  className="w-3 h-3 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>
              {/* Project selector dropdown */}
              {showProjectSelector && (
                <div className="absolute top-full left-0 mt-1 w-64 bg-white dark:bg-gray-900 rounded-lg shadow-xl border border-gray-200 dark:border-gray-800 z-50 overflow-hidden">
                  <div className="p-2 border-b border-gray-100 dark:border-gray-800">
                    <input
                      type="text"
                      value={projectSearchQuery}
                      onChange={(e) => setProjectSearchQuery(e.target.value)}
                      placeholder={t("breadcrumb.searchProjects")}
                      className="w-full text-xs border border-gray-200 dark:border-gray-700 rounded-sm px-2 py-1.5 focus:ring-1 focus:ring-purple-500 focus:border-transparent outline-hidden bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto py-1">
                    {loadingProjects ? (
                      <p className="text-xs text-gray-400 dark:text-gray-500 px-3 py-2 text-center">
                        {t("common.loading")}
                      </p>
                    ) : filteredProjects.length === 0 ? (
                      <p className="text-xs text-gray-400 dark:text-gray-500 px-3 py-2 text-center">
                        {t("breadcrumb.noProjectsFound")}
                      </p>
                    ) : (
                      filteredProjects.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => handleSelectProject(p.id)}
                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center gap-2 ${
                            p.id === projectId
                              ? "bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300"
                              : "text-gray-700 dark:text-gray-300"
                          }`}
                        >
                          <span>{p.emoji || "📁"}</span>
                          <span className="truncate">{p.name}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            {/* Separator */}
            <span className="text-gray-300 dark:text-gray-600 text-xs">/</span>
            {/* Structure toggle (folder icon) */}
            <Tooltip content={t("editor.structure")} position="bottom">
              <button
                onClick={() => setShowFloatingSidebar(!showFloatingSidebar)}
                className={`floating-sidebar-button p-1 rounded-md transition-colors shrink-0 ${showFloatingSidebar ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300" : "text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-500 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.structure")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                  />
                </svg>
              </button>
            </Tooltip>
            {/* Diagram title */}
            {isEditingDiagramTitle ? (
              <input
                ref={titleInputRef}
                type="text"
                value={editingDiagramTitle}
                onChange={(e) => setEditingDiagramTitle(e.target.value)}
                onBlur={handleSaveDiagramTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveDiagramTitle();
                  if (e.key === "Escape") handleCancelEditDiagramTitle();
                }}
                className="text-sm font-medium text-gray-900 dark:text-gray-100 bg-transparent border-b-2 border-purple-500 outline-hidden px-1 py-0.5 max-w-[200px]"
                aria-label={t("editor.editDiagramTitle")}
              />
            ) : (
              <button
                onClick={handleStartEditDiagramTitle}
                className="text-sm font-medium text-gray-900 dark:text-gray-100 hover:text-purple-600 dark:hover:text-purple-400 transition-colors truncate max-w-[200px] flex items-center gap-1"
                title={t("editor.clickToEditTitle")}
              >
                <span className="truncate">{toolbarTitle}</span>
                <svg
                  className="w-3 h-3 text-gray-400 dark:text-gray-500 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                  />
                </svg>
              </button>
            )}
            {/* Favorite: listed on the dashboard */}
            {!isEditingDiagramTitle && currentDiagram && (
              <FavoriteStarButton
                favorite={!!currentDiagram.is_favorite}
                busy={favoriteBusyId === currentDiagram.id}
                onToggle={() =>
                  handleToggleFavorite(currentDiagram.id, !currentDiagram.is_favorite)
                }
              />
            )}
            {/* Published to the community: opens the publication settings */}
            {!isEditingDiagramTitle && currentPublication && (
              <button
                type="button"
                onClick={() => setShowPublishModal(true)}
                className="shrink-0 rounded-md focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500"
                aria-label={`${t(currentPublication.hidden ? "community.public.hidden" : "community.public.label")} · ${t("community.public.manage")}`}
              >
                <PublicBadge hidden={currentPublication.hidden} />
              </button>
            )}
            {/* New diagram button — hidden when editing title */}
            {!isEditingDiagramTitle && (
              <button
                onClick={() => handleNewDiagram(null)}
                className="p-1 text-gray-400 dark:text-gray-500 hover:text-purple-600 dark:hover:text-purple-400 rounded-sm transition-colors shrink-0"
                aria-label={t("editor.newDiagram")}
                title={t("editor.newDiagram")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4v16m8-8H4"
                  />
                </svg>
              </button>
            )}
          </div>
          {/* Spacer */}
          <div className="flex-1" />
          {/* Right: all toolbar buttons */}
          <div className="flex items-center gap-0.5">
            {/* Code toggle — hidden for freehand */}
            {currentDiagram?.diagram_type !== "freehand" && (
            <Tooltip content={t("editor.code")} position="bottom">
              <button
                onClick={() => setShowCodeView(!showCodeView)}
                className={`floating-code-button p-1.5 rounded-md transition-colors ${showCodeView ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.code")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"
                  />
                </svg>
              </button>
            </Tooltip>
            )}

            {/* Description toggle */}
            <Tooltip content={t("editor.description")} position="bottom">
              <button
                onClick={() => setShowDescriptionView(!showDescriptionView)}
                className={`floating-description-button p-1.5 rounded-md transition-colors ${showDescriptionView ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.description")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
              </button>
            </Tooltip>

            {/* Appearance toggle — hidden for freehand */}
            {currentDiagram?.diagram_type !== "freehand" && (
            <Tooltip content={t("editor.appearance")} position="bottom">
              <button
                onClick={() => setShowAppearanceEditor(!showAppearanceEditor)}
                className={`floating-appearance-button p-1.5 rounded-md transition-colors ${showAppearanceEditor ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.appearance")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
                  />
                </svg>
              </button>
            </Tooltip>
            )}

            {/* Separator */}
            <div className="h-5 w-px bg-gray-300 dark:bg-gray-700 mx-1" />

            {/* AI Chat button */}
            <Tooltip content={t("editor.aiChat")} position="bottom">
              <button
                onClick={() => {
                  if (validateAIConfiguration()) setShowChatPanel(true);
                }}
                className={`px-2 py-1 rounded-md transition-colors flex items-center gap-1 ${showChatPanel ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300" : "text-purple-600 hover:text-purple-700 hover:bg-purple-50 dark:text-purple-400 dark:hover:text-purple-300 dark:hover:bg-purple-900/50"}`}
                aria-label={t("editor.aiChat")}
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M10 2C10 5.866 7.866 8 4 8C7.866 8 10 10.134 10 14C10 10.134 12.134 8 16 8C12.134 8 10 5.866 10 2Z" />
                  <path d="M18 8C18 10.21 16.71 11.5 14.5 11.5C16.71 11.5 18 12.79 18 15C18 12.79 19.29 11.5 21.5 11.5C19.29 11.5 18 10.21 18 8Z" />
                </svg>
                <span className="text-xs font-semibold">AI</span>
              </button>
            </Tooltip>

            {/* Separator */}
            <div className="h-5 w-px bg-gray-300 dark:bg-gray-700 mx-1" />

            {/* Export button (sketches export as PNG, see ExportDiagramModal) */}
            <Tooltip content={t("editor.exportDiagram")} position="bottom">
              <button
                onClick={() => setShowExportModal(true)}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded-md transition-colors"
                aria-label={t("editor.exportDiagram")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
              </button>
            </Tooltip>

            {/* Share button */}
            <Tooltip
              content={
                !diagramId
                  ? t("editor.saveDiagramFirst")
                  : t("editor.shareDiagram")
              }
              position="bottom"
            >
              <button
                onClick={() => setShowShareModal(true)}
                disabled={!diagramId}
                className={`p-1.5 rounded-md transition-colors ${!diagramId ? "text-gray-300 cursor-not-allowed dark:text-gray-600" : isShared ? "text-purple-700 hover:bg-purple-50 dark:text-purple-400 dark:hover:bg-purple-900/50" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.shareDiagram")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                  />
                </svg>
              </button>
            </Tooltip>

            {/* Publish to the community */}
            {currentDiagram && currentDiagram.diagram_type !== "freehand" && (
              <Tooltip
                content={!diagramId ? t("editor.saveDiagramFirst") : currentPublication ? t("community.public.manage") : t("community.publish.button")}
                position="bottom"
              >
                <button
                  onClick={() => setShowPublishModal(true)}
                  disabled={!diagramId}
                  className={`p-1.5 rounded-md transition-colors ${!diagramId ? "text-gray-300 cursor-not-allowed dark:text-gray-600" : currentPublication ? "text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                  aria-label={currentPublication ? t("community.public.manage") : t("community.publish.button")}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </button>
              </Tooltip>
            )}

            {/* Move diagram to another project */}
            <Tooltip content={t("editor.moveDiagram")} position="bottom">
              <button
                onClick={() =>
                  currentDiagram && handleMoveDiagram(currentDiagram.id, currentDiagram.title)
                }
                disabled={!currentDiagram}
                className={`p-1.5 rounded-md transition-colors ${!currentDiagram ? "text-gray-300 cursor-not-allowed dark:text-gray-600" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.moveDiagram")}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </button>
            </Tooltip>

            {/* Duplicate diagram */}
            <Tooltip content={t("editor.duplicateDiagram")} position="bottom">
              <button
                onClick={() =>
                  currentDiagram && handleCloneDiagram(currentDiagram.id, currentDiagram.title)
                }
                disabled={!currentDiagram}
                className={`p-1.5 rounded-md transition-colors ${!currentDiagram ? "text-gray-300 cursor-not-allowed dark:text-gray-600" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                aria-label={t("editor.duplicateDiagram")}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </button>
            </Tooltip>

            {/* Convert diagram type button */}
            {isConverting && conversionProvider && conversionModel && (
              <span
                className="badge hidden lg:inline-flex items-center"
                aria-live="polite"
              >
                {t("conversion.usingModel", {
                  provider: conversionProvider,
                  model: conversionModel,
                })}
              </span>
            )}
            <div className="relative" data-convert-menu>
              <Tooltip
                content={
                  !currentDiagram
                    ? t("editor.saveDiagramFirst")
                    : isConverting
                      ? t("conversion.converting")
                      : t("conversion.convertType")
                }
                position="bottom"
              >
                <button
                  onClick={() => setShowConvertMenu(!showConvertMenu)}
                  disabled={!currentDiagram || isConverting}
                  className={`p-1.5 rounded-md transition-colors ${!currentDiagram || isConverting ? "text-gray-300 cursor-not-allowed dark:text-gray-600" : "text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800"}`}
                  aria-label={t("conversion.convertType")}
                >
                  {isConverting ? (
                    <svg
                      className="w-4 h-4 animate-spin"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                      />
                    </svg>
                  ) : (
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                      />
                    </svg>
                  )}
                </button>
              </Tooltip>
              {/* Convert dropdown menu */}
              {showConvertMenu && currentDiagram && (
                <div className="absolute right-0 top-full mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg py-1 z-50 min-w-[160px]">
                  <p className="px-3 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    {t("conversion.convertTo")}
                  </p>
                  {currentDiagram.diagram_type === "freehand" && (
                    <button
                      onClick={() => openSketchConversion()}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-purple-50 dark:hover:bg-purple-900/30 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
                    >
                      {t("conversion.sketchConvert")}
                      <span className="block text-xs text-gray-500 dark:text-gray-400">{t("conversion.sketchConvertHint")}</span>
                    </button>
                  )}
                  {(currentDiagram.diagram_type === "freehand" ? [] : ["mermaid", "plantuml", "d2", "dbml"])
                    .filter((type) => type !== currentDiagram.diagram_type)
                    .map((type) => (
                      <button
                        key={type}
                        onClick={() => handleConvertDiagram(type)}
                        className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-purple-50 dark:hover:bg-purple-900/30 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
                      >
                        {type === "mermaid" && "Mermaid"}
                        {type === "plantuml" && "PlantUML"}
                        {type === "d2" && "D2"}
                        {type === "dbml" && "DBML"}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Separator */}
            <div className="h-5 w-px bg-gray-300 dark:bg-gray-700 mx-1" />

            {/* Zoom controls */}
            <div className="hidden md:flex items-center gap-0.5">
              <button
                onClick={handleZoomOut}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded-md transition-colors"
                aria-label={t("editor.zoomOut")}
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M20 12H4"
                  />
                </svg>
              </button>
              <span className="text-xs font-mono text-gray-600 dark:text-gray-400 min-w-[40px] text-center select-none">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={handleZoomIn}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded-md transition-colors"
                aria-label={t("editor.zoomIn")}
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4v16m8-8H4"
                  />
                </svg>
              </button>
              <button
                onClick={handleFitToScreen}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded-md transition-colors"
                aria-label={t("editor.fitToScreen")}
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 8V4h4m8 0h4v4M4 16v4h4m12-4v4h-4M8 12h8M12 8v8"
                  />
                </svg>
              </button>
            </div>

            {/* Separator */}
            <div className="h-5 w-px bg-gray-300 dark:bg-gray-700 mx-1 hidden md:block" />

            {/* Fullscreen: this toolbar only shows outside it (the exit button lives in the full-screen view). */}
            <Tooltip content={t("editor.fullscreen")} position="bottom">
              <button
                onClick={() => setIsFullscreen(true)}
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded-md transition-colors"
                aria-label={t("editor.fullscreen")}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </button>
            </Tooltip>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div
        className={`relative flex-1 flex overflow-hidden transition-all ${showNewDiagramModal && isFirstDiagram ? "blur-xs" : ""}`}
      >
        {/* Diagram switch cover: hides code, preview, footer, description and chat
            until the next diagram is fully loaded and painted, then reveals it all
            at once. The explorer stays uncovered so navigation keeps working. */}
        <div
          role="status"
          aria-live="polite"
          aria-hidden={!isSwitchingDiagram}
          className={`absolute inset-y-0 right-0 z-30 flex items-center justify-center bg-gray-50 dark:bg-gray-900 transition-opacity ease-out ${
            isSwitchingDiagram
              ? "opacity-100 duration-150"
              : "opacity-0 duration-300 pointer-events-none"
          }`}
          style={{
            left:
              showFloatingSidebar && !isMobile
                ? fileBrowserWidth + FILE_BROWSER_HANDLE_WIDTH
                : 0,
          }}
        >
          {isSwitchingDiagram && (
            <div className="flex flex-col items-center gap-3 text-gray-500 dark:text-gray-400">
              <svg className="w-8 h-8 animate-spin text-purple-600 dark:text-purple-400" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              <span className="text-sm font-medium">{t("editor.loadingDiagram")}</span>
            </div>
          )}
        </div>

        {/* File explorer — a real column (like the description panel) so it pushes
            the code panel, preview and status footer instead of covering them. */}
        {showFloatingSidebar && !isMobile && (
          <div className="floating-sidebar flex shrink-0 h-full">
            <div
              className="h-full overflow-hidden"
              style={{ width: fileBrowserWidth }}
            >
              <DiagramFileBrowser
                  projectName={project?.name || ""}
                  projectEmoji={project?.emoji}
                  projectId={projectId || ""}
                  publishedDiagrams={publishedDiagrams}
                  diagrams={filteredSidebarData.diagrams}
                  folders={filteredSidebarData.folders}
                  currentDiagramId={diagramId}
                  onClose={() => {
                    setShowFloatingSidebar(false);
                    setDiagramSearchQuery("");
                  }}
                  onNewDiagram={(folderId) => handleNewDiagram(folderId)}
                  onNewFolder={() => setShowNewFolderModal(true)}
                  onDeleteDiagram={handleDeleteDiagram}
                  onRenameDiagram={renameDiagram}
                  onDuplicateDiagram={handleCloneDiagram}
                  onToggleFavorite={handleToggleFavorite}
                  onMoveDiagramToFolder={moveDiagramToFolder}
                  onMoveDiagramToProject={handleMoveDiagram}
                  onDeleteFolder={handleDeleteFolder}
                  onEditFolder={handleEditFolder}
                  onExportProject={() => setExportProjectModal({ isOpen: true, folderId: null })}
                  onExportFolder={(id) => setExportProjectModal({ isOpen: true, folderId: id })}
                  onPresent={(folderId) => navigate(`/projects/${projectId}/present${folderId ? `?folder=${folderId}` : ''}`)}
                  onPresentFrom={(presentId, folderId) =>
                    navigate(`/projects/${projectId}/present?${folderId ? `folder=${folderId}&` : ''}start=${presentId}`)
                  }
                  onImportFiles={openImport}
                  onDragStart={handleDragStart}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDragEnd={handleDragEnd}
                  onDrop={handleDrop}
                  draggedDiagramId={draggedDiagramId}
                  dropTargetFolderId={dropTargetFolderId}
                  expandedFolders={expandedFolders}
                  onToggleFolder={toggleFolder}
                  editingFolderId={editingFolderId}
                  editingFolderName={editingFolderName}
                  onEditingFolderNameChange={setEditingFolderName}
                  onSaveFolderEdit={handleSaveFolderEdit}
                  onCancelFolderEdit={handleCancelFolderEdit}
                  closeOnSelect={false}
                  isPinned={isFileBrowserPinned}
                  onTogglePin={() => setIsFileBrowserPinned((prev) => !prev)}
                />
            </div>
            {/* Resize handle (mouse drag or arrow keys) */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t("fileBrowser.resize")}
              aria-valuenow={fileBrowserWidth}
              aria-valuemin={FILE_BROWSER_MIN_WIDTH}
              aria-valuemax={FILE_BROWSER_MAX_WIDTH}
              tabIndex={0}
              onMouseDown={handleFileBrowserResizeMouseDown}
              onKeyDown={handleFileBrowserResizeKeyDown}
              onDoubleClick={() => setFileBrowserWidth(FILE_BROWSER_DEFAULT_WIDTH)}
              title={t("fileBrowser.resize")}
              className="flex items-center justify-center w-1.5 cursor-col-resize shrink-0 bg-gray-100 dark:bg-gray-800 hover:bg-purple-200 dark:hover:bg-purple-800 active:bg-purple-300 focus:outline-hidden focus:bg-purple-300 dark:focus:bg-purple-700 transition-colors"
            >
              <div className="w-0.5 h-8 bg-gray-300 dark:bg-gray-700 rounded-full" />
            </div>
          </div>
        )}

        {/* Editor and Preview */}
        <main className="flex-1 flex overflow-hidden">
          {(() => {
            // Freehand sketches have no code view: the editor isn't mounted
            // (Monaco would re-parse the whole scene JSON on every change).
            const codeEditorPanel = isFreehandDiagram ? null : (
              <DiagramCodePanel
                key={currentDiagram?.id}
                value={diagramCode}
                onChange={setDiagramCode}
                diagramType={currentDiagram?.diagram_type || "mermaid"}
                hasError={diagramError.hasError || !!renderError}
                errorMessage={
                  diagramError.errorMessage || renderError || undefined
                }
                onCopy={handleCopyCode}
                copied={codeCopied}
                onClose={() => setShowCodeView(false)}
                isVisible={showCodeView && !isMobile}
                diagramId={diagramId}
                onFixSuccess={handleFixSuccess}
                onFixError={handleFixError}
              />
            );

            const previewPanel = (
              <div className="flex-1 flex flex-col bg-gray-50 dark:bg-gray-900 relative h-full">
                {/* Floating Modals */}

                {/* Appearance Editor Modal */}
                {showAppearanceEditor &&
                  !isMobile &&
                  (currentDiagram?.diagram_type === "mermaid" ||
                    currentDiagram?.diagram_type === "plantuml" ||
                    currentDiagram?.diagram_type === "d2" ||
                    currentDiagram?.diagram_type === "dbml") && (
                    <div className="floating-appearance absolute top-0 left-0 sm:top-4 sm:left-4 z-30 w-full sm:w-80 h-full sm:h-auto bg-white dark:bg-gray-900 sm:rounded-lg shadow-xl sm:border border-gray-200 dark:border-gray-800 sm:max-h-[calc(100vh-100px)] overflow-y-auto">
                      <div className="p-4 border-b border-gray-100 dark:border-gray-800">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">
                            {t("editor.diagramAppearance")}
                          </h3>
                          <button
                            onClick={() => setShowAppearanceEditor(false)}
                            className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 p-1"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M6 18L18 6M6 6l12 12"
                              />
                            </svg>
                          </button>
                        </div>
                      </div>
                      <div className="p-4 space-y-4">
                        {/* Mermaid Configuration */}
                        {currentDiagram?.diagram_type === "mermaid" && (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                {t("editor.theme")}
                              </label>
                              <select
                                value={diagramTheme}
                                onChange={(e) =>
                                  setDiagramTheme(e.target.value)
                                }
                                className="input"
                              >
                                {MERMAID_THEMES.map((theme) => (
                                  <option key={theme} value={theme}>
                                    {t(`mermaidOptions.themes.${theme}`)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                {t("editor.layout")}
                              </label>
                              <select
                                value={diagramLayout}
                                onChange={(e) =>
                                  setDiagramLayout(e.target.value)
                                }
                                className="input"
                              >
                                {MERMAID_LAYOUTS.map((layout) => (
                                  <option key={layout} value={layout}>
                                    {t(`mermaidOptions.layouts.${layout}`)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                {t("editor.style")}
                              </label>
                              <select
                                value={diagramLook}
                                onChange={(e) => setDiagramLook(e.target.value)}
                                className="input"
                              >
                                {MERMAID_LOOKS.map((look) => (
                                  <option key={look} value={look}>
                                    {t(`mermaidOptions.looks.${look}`)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                {t("mermaidOptions.curve")}
                              </label>
                              <select
                                value={diagramCurve}
                                onChange={(e) =>
                                  setDiagramCurve(e.target.value)
                                }
                                className="input"
                              >
                                {MERMAID_CURVES.map((curve) => (
                                  <option key={curve || "default"} value={curve}>
                                    {t(`mermaidOptions.curves.${curve || "default"}`)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Global Styling Options */}
                            <div className="pt-3 border-t border-gray-200 dark:border-gray-800">
                              <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">
                                {t("mermaidOptions.globalStyles")}
                              </p>
                              <div className="space-y-3">
                                <div>
                                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    {t("mermaidOptions.font")}
                                  </label>
                                  <select
                                    value={diagramFontFamily}
                                    onChange={(e) =>
                                      setDiagramFontFamily(e.target.value)
                                    }
                                    className="input"
                                  >
                                    <option value="">{t("mermaidOptions.fontDefault")}</option>
                                    <option value="Arial, sans-serif">
                                      Arial
                                    </option>
                                    <option value="Helvetica, sans-serif">
                                      Helvetica
                                    </option>
                                    <option value="Verdana, sans-serif">
                                      Verdana
                                    </option>
                                    <option value="Trebuchet MS, sans-serif">
                                      Trebuchet MS
                                    </option>
                                    <option value="Georgia, serif">
                                      Georgia
                                    </option>
                                    <option value="Courier New, monospace">
                                      Courier New
                                    </option>
                                    <option value="Times New Roman, serif">
                                      Times New Roman
                                    </option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    {t("mermaidOptions.fontSize")}
                                  </label>
                                  <select
                                    value={diagramFontSize}
                                    onChange={(e) =>
                                      setDiagramFontSize(e.target.value)
                                    }
                                    className="input"
                                  >
                                    {MERMAID_FONT_SIZES.map((size) => (
                                      <option key={size} value={size}>
                                        {t(`mermaidOptions.fontSizes.${size}`)}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* PlantUML Configuration */}
                        {currentDiagram?.diagram_type === "plantuml" && (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                Tema
                              </label>
                              <select
                                value={plantUMLTheme}
                                onChange={(e) =>
                                  setPlantUMLTheme(e.target.value)
                                }
                                className="input"
                              >
                                <option value="">Sin tema (por defecto)</option>
                                <optgroup label="🎨 Estilos Modernos">
                                  <option value="sketchy">
                                    Sketchy (Dibujado a mano)
                                  </option>
                                  <option value="sketchy-outline">
                                    Sketchy Outline
                                  </option>
                                  <option value="blueprint">
                                    Blueprint (Plano)
                                  </option>
                                  <option value="minty">Minty (Menta)</option>
                                  <option value="spacelab">Spacelab</option>
                                </optgroup>
                                <optgroup label="🌈 Temas de Color">
                                  <option value="bluegray">Blue Gray</option>
                                  <option value="cerulean">
                                    Cerulean (Azul cielo)
                                  </option>
                                  <option value="cerulean-outline">
                                    Cerulean Outline
                                  </option>
                                  <option value="materia">Materia</option>
                                  <option value="materia-outline">
                                    Materia Outline
                                  </option>
                                  <option value="lightgray">Light Gray</option>
                                  <option value="plain">Plain (Simple)</option>
                                </optgroup>
                                <optgroup label="🌙 Temas Oscuros">
                                  <option value="cyborg">
                                    Cyborg (Oscuro)
                                  </option>
                                  <option value="cyborg-outline">
                                    Cyborg Outline
                                  </option>
                                  <option value="superhero">
                                    Superhero (Oscuro)
                                  </option>
                                  <option value="superhero-outline">
                                    Superhero Outline
                                  </option>
                                  <option value="black-knight">
                                    Black Knight
                                  </option>
                                  <option value="hacker">
                                    Hacker (Verde Matrix)
                                  </option>
                                </optgroup>
                                <optgroup label="🕹️ Temas Retro">
                                  <option value="amiga">Amiga (Retro)</option>
                                  <option value="crt-amber">CRT Amber</option>
                                  <option value="crt-green">CRT Green</option>
                                  <option value="metal">Metal</option>
                                </optgroup>
                                <optgroup label="📄 Otros">
                                  <option value="resume-light">
                                    Resume Light
                                  </option>
                                  <option value="unitide">Unitide</option>
                                </optgroup>
                              </select>
                              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                El tema se aplica automáticamente al código
                                PlantUML
                              </p>
                            </div>
                          </div>
                        )}

                        {/* D2 Configuration */}
                        {currentDiagram?.diagram_type === "d2" && (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                {t("editor.theme")}
                              </label>
                              <select
                                value={d2ThemeId}
                                onChange={(e) =>
                                  setD2ThemeId(Number(e.target.value))
                                }
                                className="input"
                              >
                                <optgroup label="☀️ Light">
                                  {D2_THEMES.light.map((theme) => (
                                    <option key={theme.id} value={theme.id}>
                                      {theme.name}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="🌙 Dark">
                                  {D2_THEMES.dark.map((theme) => (
                                    <option key={theme.id} value={theme.id}>
                                      {theme.name}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="🖥️ Special">
                                  {D2_THEMES.special.map((theme) => (
                                    <option key={theme.id} value={theme.id}>
                                      {theme.name}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                {t("diagram.d2.themeHint")}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Background Customization - Always visible */}
                        <div className="pt-3 border-t border-gray-200 dark:border-gray-800">
                          <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-3">
                            Fondo del Visualizador
                          </p>
                          <div className="space-y-3">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Color de Fondo
                              </label>
                              <div className="flex gap-1.5 flex-wrap">
                                {[
                                  { color: "#ffffff", name: "Blanco" },
                                  { color: "#e5e7eb", name: "Gris" },
                                  { color: "#1f2937", name: "Negro" },
                                  { color: "#10b981", name: "Verde" },
                                  { color: "#3b82f6", name: "Azul" },
                                  { color: "#c084fc", name: "Lavanda" },
                                  { color: "#f472b6", name: "Rosa" },
                                  { color: "#fbbf24", name: "Amarillo" },
                                ].map(({ color, name }) => (
                                  <button
                                    key={color}
                                    onClick={() => setBackgroundColor(color)}
                                    className={`w-7 h-7 rounded-full border-2 transition-all hover:scale-110 ${
                                      backgroundColor === color
                                        ? "border-purple-500 ring-2 ring-purple-200"
                                        : "border-gray-300 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-500"
                                    }`}
                                    style={{ backgroundColor: color }}
                                    title={name}
                                  />
                                ))}
                              </div>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                Patrón de Fondo
                              </label>
                              <select
                                value={backgroundPattern}
                                onChange={(e) =>
                                  setBackgroundPattern(e.target.value)
                                }
                                className="input"
                              >
                                <option value="plain">
                                  ▭ Plano (Sin patrón)
                                </option>
                                <option value="dots">⚬ Puntos</option>
                                <option value="grid">⊞ Cuadrícula</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                {/* Controles de pantalla completa */}
                {isFullscreen && (
                  <div className="absolute top-4 right-4 z-50 flex items-center gap-2">
                    {/* Indicador de modo pantalla completa */}
                    <div className="bg-black/75 text-white px-3 py-2 rounded-lg text-xs flex items-center gap-2 backdrop-blur-xs">
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                        />
                      </svg>
                      <span>{t("editor.presentationMode")}</span>
                      <span className="text-gray-400">•</span>
                      <span className="text-gray-300">
                        {t("editor.pressEscToExit")}
                      </span>
                    </div>

                    {/* Botón para salir */}
                    <button
                      onClick={() => setIsFullscreen(false)}
                      className="bg-red-600 hover:bg-red-700 text-white p-2 rounded-lg transition-colors shadow-lg"
                      title={t('editor.exitFullscreenHint')}
                      aria-label={t('editor.exitFullscreenHint')}
                    >
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </button>
                  </div>
                )}

                {/* Controles de zoom flotantes en pantalla completa */}
                {isFullscreen && activeTab === "code" && (
                  <div className="absolute bottom-4 right-4 z-50 bg-black/75 backdrop-blur-xs rounded-lg p-2 flex items-center gap-2">
                    <button
                      onClick={handleZoomOut}
                      className="p-2 hover:bg-white/20 rounded-sm transition-colors text-white"
                      title={t('editor.zoomOut')}
                      aria-label={t('editor.zoomOut')}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M20 12H4"
                        />
                      </svg>
                    </button>
                    <span className="px-2 text-xs font-mono text-white min-w-[45px] text-center">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      onClick={handleZoomIn}
                      className="p-2 hover:bg-white/20 rounded-sm transition-colors text-white"
                      title={t('editor.zoomIn')}
                      aria-label={t('editor.zoomIn')}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 4v16m8-8H4"
                        />
                      </svg>
                    </button>
                    <div className="w-px h-6 bg-white/30 mx-1"></div>
                    <button
                      onClick={handleFitToScreen}
                      className="p-2 hover:bg-white/20 rounded-sm transition-colors text-white"
                      title={t('editor.fitToScreen')}
                      aria-label={t('editor.fitToScreen')}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
                        />
                      </svg>
                    </button>
                    <button
                      onClick={handleResetZoom}
                      className="p-2 hover:bg-white/20 rounded-sm transition-colors text-white"
                      title={t('editor.resetView')}
                      aria-label={t('editor.resetView')}
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                      </svg>
                    </button>
                  </div>
                )}

                <div
                  ref={containerRef}
                  className="flex-1 overflow-hidden p-2"
                  onMouseDown={
                    activeTab === "code" && !isFreehandDiagram
                      ? handleMouseDown
                      : undefined
                  }
                  onMouseMove={
                    activeTab === "code" && !isFreehandDiagram
                      ? handleMouseMove
                      : undefined
                  }
                  onMouseUp={
                    activeTab === "code" && !isFreehandDiagram
                      ? handleMouseUp
                      : undefined
                  }
                  onMouseLeave={
                    activeTab === "code" && !isFreehandDiagram
                      ? handleMouseUp
                      : undefined
                  }
                  {...(isFreehandDiagram ? {} : touchHandlers)}
                  style={{
                    cursor: isFreehandDiagram
                      ? "default"
                      : isPanning
                        ? "grabbing"
                        : activeTab === "code"
                          ? "grab"
                          : "default",
                    ...getBackgroundStyle(),
                  }}
                >
                  {activeTab === "code" ? (
                    <>
                      {currentDiagram?.diagram_type === "freehand" ? (
                        <div className="w-full h-full">
                          <FreehandCanvas
                            key={currentDiagram?.id}
                            initialState={diagramCode}
                            handleRef={freehandHandleRef}
                            onChange={(state) => setDiagramCode(state)}
                            zoom={zoom}
                            onZoomChange={setZoom}
                            // The pan is viewport state, saved silently with the zoom
                            initialPan={pan}
                            onPanChange={setPan}
                            imageStore={freehandImageStore}
                            onConvertSelection={openSketchConversion}
                          />
                        </div>
                      ) : (
                        <div
                          className="flex items-center justify-center min-h-full"
                          style={{
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                            transformOrigin: "center",
                            transition: isPanning
                              ? "none"
                              : "transform 0.1s ease-out",
                          }}
                        >
                          <div ref={mermaidRef}></div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="overflow-auto h-full">
                      {diagramDescription ? (
                        <MarkdownPreview>{diagramDescription}</MarkdownPreview>
                      ) : (
                        <div className="text-gray-400 text-center py-12">
                          <p className="text-sm">{t("editor.noDescription")}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Barra de Estado Inferior */}
                {!isFullscreen && (
                  <div className="sticky bottom-0 bg-white dark:bg-gray-950 border-t border-gray-200 dark:border-gray-800 px-2 sm:px-4 py-1.5 sm:py-2">
                    {/* nowrap: when side panels narrow the preview, the left info scrolls
                        horizontally instead of wrapping, and the clock never shrinks. */}
                    <div className="flex items-center justify-between gap-3 text-xs whitespace-nowrap">
                      {/* Información del lado izquierdo */}
                      <div className="flex items-center gap-2 sm:gap-4 min-w-0 overflow-x-auto scrollbar-hide">
                        {/* Estado de guardado con timestamp */}
                        <SaveStatusIndicator
                          status={saveStatus}
                          lastSavedTime={lastSavedTime}
                          timeAgo={getTimeAgo}
                          onRetry={() => void retrySave()}
                          onSaveNow={() => void flushPendingSave()}
                        />

                        {/* Separador */}
                        <div className="h-3 w-px bg-gray-300"></div>

                        {/* Información del código */}
                        <div className="flex items-center gap-1 text-gray-500">
                          <svg
                            className="w-3.5 h-3.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M4 6h16M4 12h16M4 18h16"
                            />
                          </svg>
                          <span>{t("editor.lineCount", { count: diagramCode.split("\n").length })}</span>
                        </div>

                        {/* Información del zoom (solo cuando está visible) */}
                        {activeTab === "code" && (
                          <>
                            <div className="h-3 w-px bg-gray-300 hidden sm:block"></div>
                            <div className="hidden sm:flex items-center gap-1 text-gray-500">
                              <svg
                                className="w-3.5 h-3.5"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"
                                />
                              </svg>
                              <span>
                                {t("editor.zoom")}: {Math.round(zoom * 100)}%
                              </span>
                            </div>
                          </>
                        )}

                        {/* Tipo de diagrama */}
                        <div className="h-3 w-px bg-gray-300"></div>
                        <div className="flex items-center gap-1 text-gray-500">
                          <svg
                            className="w-3.5 h-3.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
                            />
                          </svg>
                          <span>
                            {currentDiagram?.diagram_type === "mermaid"
                              ? "Mermaid"
                              : currentDiagram?.diagram_type === "d2"
                                ? "D2"
                                : currentDiagram?.diagram_type === "dbml"
                                  ? "DBML"
                                  : currentDiagram?.diagram_type === "freehand"
                                    ? t("diagram.type.freehand")
                                    : "PlantUML"}
                            {currentDiagram?.diagram_type === "mermaid" && (
                              <span className="text-gray-400 ml-1 hidden sm:inline">
                                • {diagramTheme} • {diagramLayout}
                              </span>
                            )}
                          </span>
                        </div>
                        {currentDiagram?.created_at && (
                          <>
                            <div className="h-3 w-px bg-gray-300 dark:bg-gray-700"></div>
                            <span className="text-gray-500 dark:text-gray-400">
                              {new Date(
                                currentDiagram.created_at,
                              ).toLocaleDateString(dateLocale(i18n.language), {
                                day: "2-digit",
                                month: "short",
                              })}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Fecha y hora actual con timezone del usuario */}
                      <div className="hidden sm:flex items-center gap-2 shrink-0">
                        <svg
                          className="w-3.5 h-3.5 text-gray-500"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        </svg>
                        <LiveClock timeZone={user?.timezone || "UTC"} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );

            return (
              <div className="flex h-full w-full overflow-hidden">
                {/* Code editor — always mounted (except for freehand), hidden via CSS when not active */}
                <div
                  className="shrink-0 overflow-hidden"
                  style={{
                    width:
                      showCodeView && !isMobile && currentDiagram?.diagram_type !== "freehand" ? `${codePanelWidth}px` : "0px",
                    minWidth: showCodeView && !isMobile && currentDiagram?.diagram_type !== "freehand" ? "200px" : "0px",
                    opacity: showCodeView && !isMobile && currentDiagram?.diagram_type !== "freehand" ? 1 : 0,
                    transition: isResizingCode.current
                      ? "none"
                      : "width 200ms, opacity 200ms",
                  }}
                >
                  {codeEditorPanel}
                </div>
                {/* Draggable divider — only visible when code is shown */}
                {showCodeView && !isMobile && (
                  <div
                    onMouseDown={handleCodeResizeMouseDown}
                    className="shrink-0 w-1.5 bg-gray-200 dark:bg-gray-800 hover:bg-purple-400 dark:hover:bg-purple-500 active:bg-purple-500 cursor-col-resize transition-colors flex items-center justify-center"
                  >
                    <div className="w-0.5 h-8 bg-gray-400 dark:bg-gray-500 rounded-full" />
                  </div>
                )}
                {/* Preview — always visible */}
                <div className="flex-1 min-w-0 overflow-hidden">
                  {previewPanel}
                </div>
              </div>
            );
          })()}
        </main>

        {/* Description Side Panel */}
        {showDescriptionView && !isMobile && (
          <>
            {/* Resize handle — outside the overflow-hidden panel so it's always accessible */}
            <div
              onMouseDown={handleDescriptionResizeMouseDown}
              className="floating-description-resize-handle hidden sm:flex items-center justify-center w-2 cursor-col-resize hover:bg-purple-200 active:bg-purple-300 transition-colors shrink-0 bg-gray-100 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-800"
              title={t("editor.dragToResize")}
            >
              <div className="w-0.5 h-8 bg-gray-300 dark:bg-gray-700 rounded-full" />
            </div>
            <div
              className="floating-description fixed inset-0 sm:static sm:inset-auto border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col shrink-0 overflow-hidden z-40 sm:z-auto"
              style={{
                width:
                  typeof window !== "undefined" && window.innerWidth < 640
                    ? "100%"
                    : descriptionPanelWidth,
              }}
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <svg
                      className="w-4 h-4 text-gray-500 dark:text-gray-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {t("editor.diagramDescription")}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="flex items-center gap-0.5 bg-gray-100 dark:bg-gray-800 rounded-md px-1 py-0.5 mr-1">
                      <button
                        onClick={() =>
                          setDescriptionFontSize((prev) =>
                            Math.max(10, prev - 2),
                          )
                        }
                        disabled={descriptionFontSize <= 10}
                        className="p-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 rounded-sm disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title={t('editor.decreaseFontSize')}
                        aria-label={t('editor.decreaseFontSize')}
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M20 12H4"
                          />
                        </svg>
                      </button>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-mono min-w-[28px] text-center">
                        {descriptionFontSize}
                      </span>
                      <button
                        onClick={() =>
                          setDescriptionFontSize((prev) =>
                            Math.min(32, prev + 2),
                          )
                        }
                        disabled={descriptionFontSize >= 32}
                        className="p-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 rounded-sm disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title={t('editor.increaseFontSize')}
                        aria-label={t('editor.increaseFontSize')}
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 4v16m8-8H4"
                          />
                        </svg>
                      </button>
                    </div>
                    <button
                      onClick={() =>
                        setIsDescriptionPinned(!isDescriptionPinned)
                      }
                      className={`p-1.5 rounded transition-colors ${
                        isDescriptionPinned
                          ? "text-purple-600 bg-purple-50 dark:bg-purple-900/20 hover:bg-purple-100 dark:hover:bg-purple-900/30"
                          : "text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                      }`}
                      title={
                        isDescriptionPinned
                          ? t("editor.unpinPanel")
                          : t("editor.pinPanel")
                      }
                      aria-label={
                        isDescriptionPinned
                          ? t("editor.unpinPanel")
                          : t("editor.pinPanel")
                      }
                      aria-pressed={isDescriptionPinned}
                    >
                      <PinIcon pinned={isDescriptionPinned} />
                    </button>
                    <button
                      onClick={() => {
                        setShowDescriptionView(false);
                        setIsDescriptionPinned(false);
                      }}
                      className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                {diagramDescription.trim() ? (
                  <button
                    onClick={() => {
                      setGeneratedDescription(diagramDescription);
                      setShowDescriptionConfirmModal(true);
                    }}
                    disabled={generatingDescription || !diagramCode.trim()}
                    className="w-full px-3 py-2 text-sm font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2 transition-colors"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z"
                      />
                    </svg>
                    <span>{t("ai.description.refineButton")}</span>
                  </button>
                ) : (
                  <button
                    onClick={handleGenerateDescription}
                    disabled={generatingDescription || !diagramCode.trim()}
                    className="btn btn-primary w-full flex items-center justify-center space-x-2"
                  >
                    {generatingDescription ? (
                      <>
                        <svg
                          className="animate-spin h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        <span>{t("ai.generate.generating")}</span>
                      </>
                    ) : (
                      <>
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path d="M10 2C10 5.866 7.866 8 4 8C7.866 8 10 10.134 10 14C10 10.134 12.134 8 16 8C12.134 8 10 5.866 10 2Z" />
                          <path d="M18 8C18 10.21 16.71 11.5 14.5 11.5C16.71 11.5 18 12.79 18 15C18 12.79 19.29 11.5 21.5 11.5C19.29 11.5 18 10.21 18 8Z" />
                          <path d="M17 16C17 17.657 16.157 18.5 14.5 18.5C16.157 18.5 17 19.343 17 21C17 19.343 17.843 18.5 19.5 18.5C17.843 18.5 17 17.657 17 16Z" />
                        </svg>
                        <span>{t("ai.generate.button")}</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-hidden">
                <MarkdownEditor
                  key={currentDiagram?.id}
                  value={diagramDescription}
                  onChange={setDiagramDescription}
                  placeholder={t("editor.descriptionPlaceholder")}
                  minHeight="100%"
                  fontSize={descriptionFontSize}
                  maxLength={50000}
                  editing={descriptionEditing}
                  onEditingChange={setDescriptionEditing}
                  status={
                    <SaveStatusIndicator
                      compact
                      status={saveStatus}
                      lastSavedTime={lastSavedTime}
                      timeAgo={getTimeAgo}
                      onRetry={() => void retrySave()}
                      onSaveNow={() => void flushPendingSave()}
                    />
                  }
                />
              </div>
            </div>
          </>
        )}

        {/* Panel de Chat con IA */}
        {showChatPanel && (
          <>
            {/* Resize handle — outside the overflow-hidden panel so it's always accessible */}
            {!isMobile && (
              <div
                onMouseDown={handleChatResizeMouseDown}
                className="hidden sm:flex items-center justify-center w-2 cursor-col-resize hover:bg-purple-200 active:bg-purple-300 transition-colors shrink-0 bg-gray-100 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-800"
                title={t("editor.dragToResize")}
              >
                <div className="w-0.5 h-8 bg-gray-300 dark:bg-gray-700 rounded-full" />
              </div>
            )}
            <AIChatPanel
              key={currentDiagram?.id}
              isOpen={showChatPanel}
              onClose={() => setShowChatPanel(false)}
              diagramCode={diagramCode}
              diagramType={currentDiagram?.diagram_type || "mermaid"}
              diagramId={diagramId || ""}
              onAcceptImprovement={handleImproveAccept}
              aiSettings={aiSettings}
              preferredProvider={preferredProvider}
              preferredModel={preferredModel}
              panelWidth={chatPanelWidth}
              onPreferredModelChange={(provider, model) => {
                setPreferredProvider(provider);
                setPreferredModel(model);
              }}
            />
          </>
        )}
      </div>

      {/* Import Modal */}
      {project && (
        <ImportProjectModal
          isOpen={importModal.isOpen}
          onClose={() => setImportModal({ isOpen: false, folderId: null, files: null })}
          projectId={project.id}
          folderId={importModal.folderId}
          folderName={project.folders.find((f) => f.id === importModal.folderId)?.name ?? null}
          initialFiles={importModal.files}
          onImported={handleImported}
        />
      )}

      {project && (
        <ExportProjectModal
          isOpen={exportProjectModal.isOpen}
          onClose={() => setExportProjectModal({ isOpen: false, folderId: null })}
          projectId={project.id}
          projectName={project.name}
          folders={project.folders.map((f) => ({ id: f.id, name: f.name }))}
          initialFolderId={exportProjectModal.folderId}
        />
      )}

      <ExportDiagramModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        exportOptions={exportOptions}
        setExportOptions={setExportOptions}
        exportingFormat={exportingFormat}
        pngScale={pngScale}
        setPngScale={setPngScale}
        onExportPng={handleExportPNG}
        onExportSvg={handleExportSVG}
        onExportPdf={handleExportPDF}
        onExportMarkdown={handleExportMarkdown}
        onDownloadSource={handleDownloadSource}
        diagramType={currentDiagram?.diagram_type}
      />

      {/* New Diagram Modal */}
      {showNewDiagramModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div
            className={`bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full mx-4 ${isFirstDiagram ? "max-w-2xl" : "max-w-lg"}`}
          >
            {isFirstDiagram && (
              <div className="px-8 py-6 border-b border-gray-200 dark:border-gray-800 text-center">
                <div className="inline-flex items-center justify-center w-16 h-16 bg-purple-100 dark:bg-purple-900/30 rounded-full mb-4">
                  <svg
                    className="w-8 h-8 text-purple-600 dark:text-purple-400"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
                  {t("editor.newDiagramModal.firstTitle")}
                </h3>
                <p className="text-gray-600 dark:text-gray-400">
                  {t("editor.startVisualizing")}
                </p>
              </div>
            )}

            {!isFirstDiagram && (
              <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                  {t("editor.newDiagram")}
                </h3>
              </div>
            )}

            <div
              className={`space-y-5 ${isFirstDiagram ? "px-8 py-6" : "px-6 py-4"}`}
            >
              <div>
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  {t("editor.diagramName")}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newDiagramName}
                  onChange={(e) => setNewDiagramName(e.target.value)}
                  placeholder={t("editor.diagramNamePlaceholder")}
                  className="input h-10"
                  autoFocus
                />
                {isFirstDiagram && (
                  <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                    {t("editor.diagramNameHint")}
                  </p>
                )}
              </div>

              {/* Diagram Type Selector */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-3">
                  {t("editor.diagramType")}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-col gap-2">
                  {[
                    {
                      type: "mermaid" as const,
                      icon: "🧜‍♀️",
                      name: "Mermaid",
                      desc: t("editor.mermaidDesc"),
                    },
                    {
                      type: "plantuml" as const,
                      icon: "🌱",
                      name: "PlantUML",
                      desc: t("editor.plantumlDesc"),
                    },
                    {
                      type: "d2" as const,
                      icon: "📐",
                      name: "D2",
                      desc: t("diagram.type.d2Description"),
                    },
                    {
                      type: "dbml" as const,
                      icon: "🗄️",
                      name: "DBML",
                      desc: t("diagram.type.dbmlDescription"),
                    },
                    {
                      type: "freehand" as const,
                      icon: "✏️",
                      name: t("diagram.type.freehand"),
                      desc: t("diagram.type.freehandDescription"),
                    },
                  ].map(({ type, icon, name, desc }) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setNewDiagramType(type)}
                      className={`flex items-center gap-3 px-4 py-3 border-2 rounded-lg transition-all text-left ${
                        newDiagramType === type
                          ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20"
                          : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                      }`}
                    >
                      <span
                        className={`text-xl shrink-0 ${newDiagramType === type ? "scale-110" : ""} transition-transform`}
                      >
                        {icon}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold ${newDiagramType === type ? "text-purple-700 dark:text-purple-300" : "text-gray-700 dark:text-gray-300"}`}
                        >
                          {name}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {desc}
                        </div>
                      </div>
                      {newDiagramType === type && (
                        <svg
                          className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0 ml-auto"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {!isFirstDiagram &&
                project?.folders &&
                project.folders.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {t("editor.newDiagramModal.folderOptional")}
                    </label>
                    <select
                      value={newDiagramFolderId || ""}
                      onChange={(e) =>
                        setNewDiagramFolderId(e.target.value || null)
                      }
                      className="input"
                    >
                      <option value="">{t("editor.newDiagramModal.noFolder")}</option>
                      {project.folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              {isFirstDiagram && (
                <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-lg p-4">
                  <div className="flex items-start">
                    <svg
                      className="w-5 h-5 text-purple-500 dark:text-purple-400 mt-0.5 mr-3 shrink-0"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <div className="flex-1">
                      <p className="text-sm text-purple-800 dark:text-purple-300">
                        <strong>{t("project.whatNext")}</strong>{" "}
                        {t("editor.newDiagramModal.whatNextBody")}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div
              className={`border-t border-gray-200 dark:border-gray-800 ${isFirstDiagram ? "px-8 py-6" : "px-6 py-4 flex justify-end gap-3"}`}
            >
              {isFirstDiagram ? (
                <div className="flex flex-col gap-3">
                  <button
                    onClick={handleCreateDiagram}
                    disabled={creatingDiagram || !newDiagramName.trim()}
                    className="btn btn-primary w-full"
                  >
                    {creatingDiagram ? (
                      <span className="flex items-center justify-center">
                        <svg
                          className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        {t("editor.newDiagramModal.creating")}
                      </span>
                    ) : (
                      t("editor.newDiagramModal.createAndStart")
                    )}
                  </button>
                  <button
                    onClick={() => navigate("/dashboard")}
                    disabled={creatingDiagram}
                    className="btn btn-ghost w-full"
                  >
                    {t("editor.newDiagramModal.backToDashboard")}
                  </button>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => {
                      setShowNewDiagramModal(false);
                      setNewDiagramName("");
                      setNewDiagramFolderId(null);
                      setIsFirstDiagram(false);
                    }}
                    disabled={creatingDiagram}
                    className="btn btn-secondary"
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    onClick={handleCreateDiagram}
                    disabled={creatingDiagram || !newDiagramName.trim()}
                    className="btn btn-primary"
                  >
                    {creatingDiagram ? (
                      <span className="flex items-center justify-center">
                        <svg
                          className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        {t("editor.newDiagramModal.creating")}
                      </span>
                    ) : (
                      t("editor.newDiagramModal.create")
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      {showNewFolderModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 max-w-md w-full mx-4">
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {t("editor.newFolder")}
              </h3>
            </div>

            <div className="px-6 py-4 space-y-4">
              <div>
                <label
                  htmlFor="new-folder-name"
                  className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
                >
                  {t("folder.name")}
                </label>
                <input
                  id="new-folder-name"
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !creatingFolder) handleCreateFolder();
                  }}
                  placeholder={t("editor.folderNamePlaceholder")}
                  className="input"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("fileBrowser.folderColor")}
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    "#3B82F6",
                    "#10B981",
                    "#F59E0B",
                    "#EF4444",
                    "#8B5CF6",
                    "#EC4899",
                    "#06B6D4",
                    "#F97316",
                    "#84CC16",
                    "#6366F1",
                    "#14B8A6",
                    "#A855F7",
                  ].map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewFolderColor(color)}
                      aria-label={t("fileBrowser.colorOption", { color })}
                      aria-pressed={newFolderColor === color}
                      className={`w-8 h-8 rounded-full border-2 transition-all hover:scale-110 focus:outline-hidden focus:ring-2 focus:ring-purple-500 ${
                        newFolderColor === color
                          ? "border-gray-900 dark:border-white scale-110 ring-2 ring-purple-300"
                          : "border-gray-300 dark:border-gray-700"
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowNewFolderModal(false);
                  setNewFolderName("");
                  setNewFolderColor("#3B82F6");
                }}
                disabled={creatingFolder}
                className="btn btn-secondary"
              >
                {t("common.cancel")}
              </button>
              <button
                onClick={handleCreateFolder}
                disabled={creatingFolder || !newFolderName.trim()}
                className="btn btn-primary"
              >
                {creatingFolder
                  ? t("folder.creating")
                  : t("fileBrowser.createFolder")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Error message */}
      <ErrorToast message={project ? error : null} onClose={clearError} />

      {/* Undo for an applied AI proposal */}
      {appliedUndo && (
        <div
          role="status"
          className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900 shadow-lg ring-1 ring-black/5 dark:ring-white/10 pl-4 pr-2 py-2 text-sm"
        >
          <svg className="w-4 h-4 text-green-400 dark:text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span>{t("editor.proposalApplied")}</span>
          <button
            type="button"
            onClick={() => {
              setDiagramCode(appliedUndo.previous);
              setAppliedUndo(null);
            }}
            className="rounded-md px-2 py-1 font-medium text-purple-300 dark:text-purple-700 hover:bg-white/10 dark:hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
          >
            {t("editor.undo")}
          </button>
        </div>
      )}

      {/* Delete Folder Confirmation Modal */}
      <DeleteFolderModal
        isOpen={deleteFolderModal.isOpen}
        onClose={() =>
          setDeleteFolderModal({
            isOpen: false,
            folderId: null,
            folderName: "",
            diagramCount: 0,
          })
        }
        onConfirm={confirmDeleteFolder}
        folderName={deleteFolderModal.folderName}
        diagramCount={deleteFolderModal.diagramCount}
      />

      <MoveDiagramModal
        isOpen={moveDiagramModal.isOpen}
        diagramName={moveDiagramModal.diagramName}
        projects={allProjects}
        currentProjectId={projectId || ""}
        isLoadingProjects={loadingProjects}
        onClose={() =>
          setMoveDiagramModal({ isOpen: false, diagramId: null, diagramName: "" })
        }
        onConfirm={confirmMoveDiagram}
      />

      <CloneDiagramModal
        isOpen={cloneDiagramModal.isOpen}
        diagramName={cloneDiagramModal.diagramName}
        onClose={() =>
          setCloneDiagramModal({ isOpen: false, diagramId: null, diagramName: "" })
        }
        onConfirm={confirmCloneDiagram}
      />

      {/* Delete Diagram Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteDiagramModal.isOpen}
        onClose={() =>
          setDeleteDiagramModal({
            isOpen: false,
            diagramId: null,
            diagramName: "",
          })
        }
        onConfirm={confirmDeleteDiagram}
        title={t('editor.deleteDiagram')}
        message={t('editor.deleteDiagramConfirm', { name: deleteDiagramModal.diagramName })}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        isDangerous={true}
      />

      <NoAIProviderModal
        isOpen={showNoAIModal}
        onClose={() => setShowNoAIModal(false)}
      />

      <UpgradePlanModal
        isOpen={!!upgradePlan}
        onClose={() => setUpgradePlan(null)}
        resourceType={upgradePlan?.resourceType || ""}
        currentUsage={upgradePlan?.currentUsage || 0}
        limit={upgradePlan?.limit || 0}
        publicCounts={upgradePlan?.publicCounts}
      />

      {/* Share Diagram Modal */}
      {diagramId && (
        <ShareDiagramModal
          isOpen={showShareModal}
          onClose={() => {
            setShowShareModal(false);
            checkSharedStatus(diagramId);
          }}
          diagramId={diagramId}
          diagramTitle={diagramTitle}
        />
      )}

      {/* Fix Diagram Diff Modal */}
      {diagramId && (
        <PublishToCommunityModal
          isOpen={showPublishModal}
          onClose={() => setShowPublishModal(false)}
          diagramId={diagramId}
          diagramType={currentDiagram?.diagram_type || "mermaid"}
          description={diagramDescription}
          onDescriptionChange={setDiagramDescription}
          onBeforePublish={flushPendingSave}
          onPublicationChange={refreshPublished}
        />
      )}

      {showFixDiffModal && fixResult && (
        <DiagramDiffView
          originalCode={fixResult.original_code}
          correctedCode={fixResult.corrected_code}
          explanation={fixResult.explanation}
          changesSummary={fixResult.changes_summary}
          diagramType={currentDiagram?.diagram_type}
          onApply={handleApplyFix}
          onCancel={handleCancelFix}
        />
      )}

      {/* Interaction lock while the AI conversion is in progress. */}
      {isConverting && (
        <div
          className="fixed inset-0 z-100 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="conversion-progress-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-6 text-center shadow-lg ring-1 ring-black/5 dark:ring-white/10 dark:border-gray-800 dark:bg-gray-900">
            <svg
              className="mx-auto h-9 w-9 animate-spin text-purple-600 dark:text-purple-400"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
            <h2
              id="conversion-progress-title"
              className="mt-4 text-lg font-semibold text-gray-900 dark:text-gray-100"
            >
              {t("conversion.converting")}
            </h2>
            {conversionProvider && conversionModel && (
              <p className="mt-2 text-sm font-medium text-purple-700 dark:text-purple-300">
                {t("conversion.usingModel", {
                  provider: conversionProvider,
                  model: conversionModel,
                })}
              </p>
            )}
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
              {t("conversion.interactionLocked")}
            </p>
          </div>
        </div>
      )}

      {/* Freehand sketch -> diagram */}
      <SketchConversionModal
        isOpen={!!sketchConversion}
        onClose={() => setSketchConversion(null)}
        title={diagramTitle}
        elements={sketchConversion?.elements ?? []}
        selectedIds={sketchConversion?.selectedIds ?? EMPTY_IDS}
        renderPng={renderSketchPng}
        hasAI={!!aiSettings?.providers?.length}
        provider={conversionProvider}
        model={conversionModel}
        onCreate={createFromSketch}
      />

      {/* Diagram Conversion Preview Modal */}
      {showConversionModal && conversionResult && (
        <DiagramConversionModal
          conversionResult={conversionResult}
          onApply={handleApplyConversion}
          onCancel={handleCancelConversion}
        />
      )}

      {/* Fix Error Notification */}
      {fixError && (
        <div className="fixed bottom-4 right-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md shadow-lg max-w-md z-50">
          <div className="flex items-start gap-2">
            <svg
              className="w-5 h-5 text-red-600 shrink-0 mt-0.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div>
              <p className="font-semibold text-sm">{t("common.error")}</p>
              <p className="text-sm mt-1">{fixError}</p>
            </div>
          </div>
        </div>
      )}

      {/* Generated Description Confirmation Modal */}
      {showDescriptionConfirmModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
                    {t("ai.description.modalTitle")}
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    {t("ai.description.modalSubtitle")}
                  </p>
                </div>
                <button
                  onClick={handleRejectDescription}
                  className="text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-300"
                >
                  <svg
                    className="w-6 h-6"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* Content - Markdown Preview */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {refining ? (
                <div className="flex items-center justify-center py-12">
                  <div className="text-center">
                    <svg
                      className="animate-spin h-8 w-8 text-purple-600 mx-auto mb-3"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                    <p className="text-gray-500 dark:text-gray-400">
                      {t("ai.description.refining")}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="prose prose-sm max-w-none prose-headings:text-gray-900 dark:prose-headings:text-gray-100 prose-p:text-gray-700 dark:prose-p:text-gray-300 prose-strong:text-gray-900 dark:prose-strong:text-gray-100 prose-ul:text-gray-700 dark:prose-ul:text-gray-300 prose-ol:text-gray-700 dark:prose-ol:text-gray-300 prose-li:text-gray-700 dark:prose-li:text-gray-300 prose-a:text-purple-600 dark:prose-a:text-purple-400 prose-code:text-purple-700 dark:prose-code:text-purple-300 prose-code:bg-purple-50 dark:prose-code:bg-purple-900/30 prose-blockquote:text-gray-600 dark:prose-blockquote:text-gray-400 prose-blockquote:border-gray-300 dark:prose-blockquote:border-gray-700">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {generatedDescription}
                  </ReactMarkdown>
                </div>
              )}
            </div>

            {/* Refine Input */}
            <div className="px-6 py-3 border-t border-gray-100 dark:border-gray-800">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={refineInput}
                  onChange={(e) => setRefineInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !refining && refineInput.trim()) {
                      handleRefineDescription();
                    }
                  }}
                  placeholder={t("ai.description.refinePlaceholder")}
                  disabled={refining}
                  className="input flex-1 disabled:opacity-50"
                />
                <button
                  onClick={handleRefineDescription}
                  disabled={refining || !refineInput.trim()}
                  className="btn btn-primary flex items-center gap-2"
                >
                  {refining ? (
                    <>
                      <svg
                        className="animate-spin h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        ></circle>
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                        ></path>
                      </svg>
                      <span>{t("ai.description.refining")}</span>
                    </>
                  ) : (
                    <span>{t("ai.description.refineButton")}</span>
                  )}
                </button>
              </div>
            </div>

            {/* Footer - Actions */}
            <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-3">
              <button
                onClick={handleRejectDescription}
                className="btn btn-secondary"
              >
                {t("ai.description.reject")}
              </button>
              <button
                onClick={handleAcceptDescription}
                className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-colors"
              >
                {t("ai.description.accept")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom toolbar — replaces top toolbar on small screens */}
      {isMobile && !isFullscreen && (
        <MobileBottomToolbar
          onToggleCode={() => {
            setShowCodeView(!showCodeView);
            setShowChatPanel(false);
          }}
          onToggleDescription={() => {
            setShowDescriptionView(!showDescriptionView);
            setShowChatPanel(false);
          }}
          onToggleFileBrowser={() => {
            setShowFloatingSidebar(!showFloatingSidebar);
            setShowChatPanel(false);
          }}
          onToggleAppearance={() => {
            setShowAppearanceEditor(!showAppearanceEditor);
            setShowChatPanel(false);
          }}
          onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
          onExport={() => setShowExportModal(true)}
          onShare={() => setShowShareModal(true)}
          onToggleChat={() => {
            if (validateAIConfiguration()) setShowChatPanel(!showChatPanel);
          }}
          isCodeOpen={showCodeView}
          isDescriptionOpen={showDescriptionView}
          isFullscreen={isFullscreen}
          isChatOpen={showChatPanel}
          isShared={isShared}
        />
      )}

      {/* Mobile bottom sheets for code and description panels */}
      {isMobile && (
        <>
          <BottomSheet
            isOpen={showCodeView && !isFreehandDiagram}
            onClose={() => setShowCodeView(false)}
            height="h-[65vh]"
          >
            <DiagramCodePanel
              key={currentDiagram?.id}
              value={diagramCode}
              onChange={setDiagramCode}
              diagramType={currentDiagram?.diagram_type || "mermaid"}
              hasError={diagramError.hasError || !!renderError}
              errorMessage={
                diagramError.errorMessage || renderError || undefined
              }
              onCopy={handleCopyCode}
              copied={codeCopied}
              diagramId={diagramId}
              onFixSuccess={handleFixSuccess}
              onFixError={handleFixError}
              onClose={() => setShowCodeView(false)}
            />
          </BottomSheet>

          <BottomSheet
            isOpen={showDescriptionView}
            onClose={() => {
              setShowDescriptionView(false);
              setIsDescriptionPinned(false);
            }}
            title={t("editor.description")}
            height="h-[55vh]"
          >
            <div className="p-4 h-full flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto">
                <MarkdownEditor
                  key={currentDiagram?.id}
                  value={diagramDescription}
                  onChange={setDiagramDescription}
                  fontSize={descriptionFontSize}
                  maxLength={50000}
                  editing={descriptionEditing}
                  onEditingChange={setDescriptionEditing}
                  status={
                    <SaveStatusIndicator
                      compact
                      status={saveStatus}
                      lastSavedTime={lastSavedTime}
                      timeAgo={getTimeAgo}
                      onRetry={() => void retrySave()}
                      onSaveNow={() => void flushPendingSave()}
                    />
                  }
                />
              </div>
              {/* AI Generate / Refine button — same as desktop */}
              <div className="shrink-0 pt-3 border-t border-gray-100 dark:border-gray-800">
                {diagramDescription.trim() ? (
                  <button
                    onClick={() => {
                      setGeneratedDescription(diagramDescription);
                      setShowDescriptionConfirmModal(true);
                    }}
                    disabled={generatingDescription || !diagramCode.trim()}
                    className="w-full px-3 py-2 text-sm font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2 transition-colors"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z"
                      />
                    </svg>
                    <span>{t("ai.description.refineButton")}</span>
                  </button>
                ) : (
                  <button
                    onClick={handleGenerateDescription}
                    disabled={generatingDescription || !diagramCode.trim()}
                    className="btn btn-primary w-full flex items-center justify-center space-x-2"
                  >
                    {generatingDescription ? (
                      <>
                        <svg
                          className="animate-spin h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        <span>{t("ai.generate.generating")}</span>
                      </>
                    ) : (
                      <>
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <path d="M10 2C10 5.866 7.866 8 4 8C7.866 8 10 10.134 10 14C10 10.134 12.134 8 16 8C12.134 8 10 5.866 10 2Z" />
                          <path d="M18 8C18 10.21 16.71 11.5 14.5 11.5C16.71 11.5 18 12.79 18 15C18 12.79 19.29 11.5 21.5 11.5C19.29 11.5 18 10.21 18 8Z" />
                        </svg>
                        <span>{t("ai.generate.button")}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </BottomSheet>

          <BottomSheet
            isOpen={showFloatingSidebar}
            onClose={() => setShowFloatingSidebar(false)}
            title={t("editor.structure")}
            height="h-[70vh]"
          >
            <DiagramFileBrowser
              projectName={project?.name || ""}
              projectEmoji={project?.emoji}
              projectId={projectId || ""}
              publishedDiagrams={publishedDiagrams}
              diagrams={project?.diagrams || []}
              folders={project?.folders || []}
              currentDiagramId={diagramId}
              onClose={() => setShowFloatingSidebar(false)}
              onPresent={(folderId) => navigate(`/projects/${projectId}/present${folderId ? `?folder=${folderId}` : ''}`)}
                  onPresentFrom={(presentId, folderId) =>
                    navigate(`/projects/${projectId}/present?${folderId ? `folder=${folderId}&` : ''}start=${presentId}`)
                  }
              onNewDiagram={(folderId) => {
                setShowFloatingSidebar(false);
                handleNewDiagram(folderId || null);
              }}
              onNewFolder={() => {
                setShowFloatingSidebar(false);
                setShowNewFolderModal(true);
              }}
              onDeleteDiagram={(id, name) =>
                setDeleteDiagramModal({
                  isOpen: true,
                  diagramId: id,
                  diagramName: name,
                })
              }
              onRenameDiagram={renameDiagram}
              onToggleFavorite={handleToggleFavorite}
              onDuplicateDiagram={(id, name) => {
                setShowFloatingSidebar(false);
                handleCloneDiagram(id, name);
              }}
              onMoveDiagramToFolder={moveDiagramToFolder}
              onMoveDiagramToProject={(id, name) => {
                setShowFloatingSidebar(false);
                handleMoveDiagram(id, name);
              }}
              onDeleteFolder={(id, name, count) =>
                setDeleteFolderModal({
                  isOpen: true,
                  folderId: id,
                  folderName: name,
                  diagramCount: count,
                })
              }
              onEditFolder={(id, name) => {
                setEditingFolderId(id);
                setEditingFolderName(name);
              }}
              onExportProject={() => {
                setShowFloatingSidebar(false);
                setExportProjectModal({ isOpen: true, folderId: null });
              }}
              onExportFolder={(id) => {
                setShowFloatingSidebar(false);
                setExportProjectModal({ isOpen: true, folderId: id });
              }}
              onImportFiles={(files, folderId) => {
                setShowFloatingSidebar(false);
                openImport(files, folderId);
              }}
              onDragStart={(id) => setDraggedDiagramId(id)}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDragEnd={handleDragEnd}
              onDrop={handleDrop}
              draggedDiagramId={draggedDiagramId}
              dropTargetFolderId={dropTargetFolderId}
              expandedFolders={expandedFolders}
              onToggleFolder={(folderId) => {
                toggleFolder(folderId);
              }}
              editingFolderId={editingFolderId}
              editingFolderName={editingFolderName}
              onEditingFolderNameChange={setEditingFolderName}
              onSaveFolderEdit={handleSaveFolderEdit}
              onCancelFolderEdit={handleCancelFolderEdit}
            />
          </BottomSheet>

          <BottomSheet
            isOpen={showAppearanceEditor}
            onClose={() => setShowAppearanceEditor(false)}
            title={t("editor.style")}
            height="h-[60vh]"
          >
            <div className="p-4 h-full overflow-y-auto space-y-4">
              {/* Theme / layout controls — reuse existing state */}
              {currentDiagram?.diagram_type === "mermaid" && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">
                      {t("editor.theme")}
                    </label>
                    <select
                      value={diagramTheme}
                      onChange={(e) => setDiagramTheme(e.target.value)}
                      className="w-full border rounded-sm px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700"
                    >
                      {MERMAID_THEMES.map((theme) => (
                        <option key={theme} value={theme}>
                          {t(`mermaidOptions.themes.${theme}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">
                      {t("editor.layout")}
                    </label>
                    <select
                      value={diagramLayout}
                      onChange={(e) => setDiagramLayout(e.target.value)}
                      className="w-full border rounded-sm px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700"
                    >
                      {MERMAID_LAYOUTS.map((layout) => (
                        <option key={layout} value={layout}>
                          {t(`mermaidOptions.layouts.${layout}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              {/* Background controls */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  {t("editor.backgroundColor")}
                </label>
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => setBackgroundColor(e.target.value)}
                  className="w-full h-8 rounded-sm cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  {t("editor.backgroundPattern")}
                </label>
                <select
                  value={backgroundPattern}
                  onChange={(e) => setBackgroundPattern(e.target.value)}
                  className="w-full border rounded-sm px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-700"
                >
                  <option value="plain">{t("editor.plain")}</option>
                  <option value="dots">{t("editor.dots")}</option>
                  <option value="grid">{t("editor.grid")}</option>
                </select>
              </div>
            </div>
          </BottomSheet>
        </>
      )}
    </div>
  );
}
