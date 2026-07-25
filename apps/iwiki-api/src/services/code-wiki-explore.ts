import type { RepoFile } from './code-wiki-filter.js';
import {
  buildRepoTreeSummary,
  chunkFiles,
  selectBootstrapFiles,
  selectProjectDocFiles,
} from './code-wiki-filter.js';
import { completeChat } from './code-wiki-llm.js';

export type ProgressFn = (message: string) => void | Promise<void>;

const EXPLORE_BATCH =
  Number(process.env.CODE_WIKI_EXPLORE_BATCH) > 0
    ? Math.floor(Number(process.env.CODE_WIKI_EXPLORE_BATCH))
    : 28;

function extractJsonObject(text: string): unknown {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fence ? fence[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('模型未返回 JSON');
  return JSON.parse(raw.slice(start, end + 1));
}

function orderByPrefer(files: RepoFile[], prefer: RegExp): RepoFile[] {
  const preferred = files.filter((f) => prefer.test(f.path));
  const rest = files.filter((f) => !prefer.test(f.path));
  return [...preferred, ...rest];
}

function formatSnippets(files: RepoFile[], perFile = 2200): string {
  return files
    .map((f) => `### ${f.path}\n\`\`\`${f.language}\n${f.content.slice(0, perFile)}\n\`\`\``)
    .join('\n\n');
}

export type ProjectProfile = {
  projectType: string;
  category: string;
  hasHttpApi: boolean;
  stack: string[];
  summary: string;
};

/** 文档优先初探：先看 README/docs，没有则搜其它说明 + 入口配置 */
export type DocSurvey = {
  complete: boolean;
  hasReadme: boolean;
  docPaths: string[];
  source: 'readme' | 'project_docs' | 'bootstrap' | 'mixed';
  preliminarySummary: string;
  hintedFeatures: string[];
  hintedArchitecture: string;
  entryHints: string[];
  openQuestions: string[];
  notes: string;
};

export type FeatureExploration = {
  complete: boolean;
  features: {
    name: string;
    description: string;
    /** 怎么做到的：入口、关键流程、核心数据结构（基于证据） */
    howItWorks?: string;
    evidencePaths: string[];
  }[];
  notes: string;
};

export type ArchitectureExploration = {
  complete: boolean;
  overview: string;
  layers: string[];
  keyModules: {
    name: string;
    responsibility: string;
    path?: string;
    /** 是否内核/核心引擎（调度、运行时、主循环、框架底座等） */
    isCore?: boolean;
  }[];
  dataFlow: string;
  notes: string;
};

export type ModuleImplementation = {
  name: string;
  isCore: boolean;
  role: string;
  entryPoints: string[];
  /** 实现机制：怎么初始化、关键算法/状态机、与其它模块如何协作 */
  mechanism: string;
  keySymbols: string[];
  callFlow: string;
  evidencePaths: string[];
};

export type ImplementationExploration = {
  complete: boolean;
  modules: ModuleImplementation[];
  notes: string;
};

export type ApiEndpointDoc = {
  method: string;
  path: string;
  summary: string;
  auth?: string;
  request: {
    pathParams?: string;
    query?: string;
    headers?: string;
    body?: string;
  };
  response: {
    success?: string;
    errors?: string;
  };
  evidencePath: string;
};

export type ApiExploration = {
  complete: boolean;
  skipped: boolean;
  basePath?: string;
  endpoints: ApiEndpointDoc[];
  notes: string;
};

export type RepoExploration = {
  profile: ProjectProfile;
  survey: DocSurvey;
  features: FeatureExploration;
  architecture: ArchitectureExploration;
  implementations: ImplementationExploration;
  api: ApiExploration;
};

function heuristicHasApi(files: RepoFile[]): boolean {
  return files.some(
    (f) =>
      /(^|\/)(routes?|controllers?|api|openapi|swagger)(\/|\.|$)/i.test(f.path) ||
      /\b(app\.(get|post|put|patch|delete)|router\.(get|post)|@Get|@Post|FastAPI|APIRouter)\b/.test(
        f.content.slice(0, 8000)
      )
  );
}

function surveyContextBlock(survey?: DocSurvey | null): string {
  if (!survey?.complete) return '（尚无文档初探结论）';
  return `【文档初探】来源=${survey.source}；有README=${survey.hasReadme ? '是' : '否'}
摘要：${survey.preliminarySummary}
文档路径：${survey.docPaths.slice(0, 20).join(', ') || '无'}
暗示功能：${survey.hintedFeatures.join('、') || '无'}
暗示架构：${survey.hintedArchitecture || '无'}
入口提示：${survey.entryHints.join('、') || '无'}
待深挖问题：${survey.openQuestions.join('；') || '无'}
备注：${survey.notes}`;
}

/**
 * 文档优先初探：先 README / docs / 项目内文档；
 * 若没有，则用配置清单 + 入口源码做 bootstrap 初探，再进入深度探索。
 */
export async function surveyFromDocs(
  repoName: string,
  files: RepoFile[],
  modelId: string,
  onProgress?: ProgressFn
): Promise<DocSurvey> {
  const docFiles = selectProjectDocFiles(files, 40);
  const hasReadme = docFiles.some((f) => /(^|\/)readme(\.[a-z0-9]+)?$/i.test(f.path));
  let source: DocSurvey['source'] = 'bootstrap';
  let evidence: RepoFile[] = [];

  if (docFiles.length && hasReadme) {
    source = docFiles.length > 1 ? 'mixed' : 'readme';
    evidence = docFiles.slice(0, 24);
    await onProgress?.(
      `文档初探：发现 README，连同 ${evidence.length} 份文档优先阅读…`
    );
  } else if (docFiles.length) {
    source = 'project_docs';
    evidence = docFiles.slice(0, 24);
    await onProgress?.(
      `文档初探：未找到 README，已搜索到 ${evidence.length} 份项目文档，据此初探…`
    );
  } else {
    source = 'bootstrap';
    evidence = selectBootstrapFiles(files, 18);
    await onProgress?.(
      `文档初探：仓库无明显 README/文档，改用配置与入口文件（${evidence.length} 个）做初步探索…`
    );
  }

  const tree = buildRepoTreeSummary(files, 120);
  const sample = formatSnippets(evidence, 3500);
  try {
    const text = await completeChat(
      [
        {
          role: 'system',
          content:
            '你是仓库侦察 Agent。只输出 JSON。任务是「初步探索」：先根据 README/项目文档（或入口配置）建立全局图景，列出后续应深挖的问题。禁止臆造文档未提及的细节；不确定写「文档未体现」。',
        },
        {
          role: 'user',
          content: `仓库：${repoName}
初探材料来源：${source}${hasReadme ? '（含 README）' : '（无 README）'}

目录摘要（全仓）：
${tree}

初探材料（文档优先 / 或 bootstrap）：
${sample}

输出 JSON：
{
  "preliminarySummary": "2～5 句：项目是做什么的、给谁用、大致怎么组织",
  "hintedFeatures": ["文档/配置暗示的功能点"],
  "hintedArchitecture": "文档暗示的架构/模块划分（没有则写文档未体现）",
  "entryHints": ["建议深挖的入口路径或模块名"],
  "openQuestions": ["深度探索时应重点核实的问题，如内核如何启动、鉴权怎么做"],
  "notes": "初探备注（例如缺 README、仅有 package.json 等）"
}`,
        },
      ],
      modelId
    );
    const parsed = extractJsonObject(text) as Partial<DocSurvey>;
    return {
      complete: true,
      hasReadme,
      docPaths: evidence.map((f) => f.path),
      source,
      preliminarySummary: String(parsed.preliminarySummary || ''),
      hintedFeatures: Array.isArray(parsed.hintedFeatures)
        ? parsed.hintedFeatures.map(String).slice(0, 30)
        : [],
      hintedArchitecture: String(parsed.hintedArchitecture || ''),
      entryHints: Array.isArray(parsed.entryHints)
        ? parsed.entryHints.map(String).slice(0, 20)
        : [],
      openQuestions: Array.isArray(parsed.openQuestions)
        ? parsed.openQuestions.map(String).slice(0, 20)
        : [],
      notes: String(parsed.notes || ''),
    };
  } catch (e) {
    return {
      complete: true,
      hasReadme,
      docPaths: evidence.map((f) => f.path),
      source,
      preliminarySummary: hasReadme
        ? '已定位 README，但初探解析失败，将转入源码深探。'
        : docFiles.length
          ? '已定位项目文档，但初探解析失败，将转入源码深探。'
          : '无明显文档，将直接基于源码深探。',
      hintedFeatures: [],
      hintedArchitecture: '',
      entryHints: [],
      openQuestions: ['全仓分批核实功能与架构实现'],
      notes: `初探解析失败：${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

export async function classifyProject(
  repoName: string,
  files: RepoFile[],
  modelId: string,
  onProgress?: ProgressFn,
  survey?: DocSurvey | null
): Promise<ProjectProfile> {
  await onProgress?.(`判断项目类型（共 ${files.length} 个源码文件）…`);
  const tree = buildRepoTreeSummary(files, 250);
  const sample = formatSnippets(
    orderByPrefer(
      files,
      /(package\.json|pyproject|go\.mod|Cargo\.toml|pom\.xml|README|Dockerfile|compose)/i
    ).slice(0, 12),
    1500
  );
  const text = await completeChat(
    [
      {
        role: 'system',
        content:
          '你是资深软件架构师。只输出合法 JSON。根据证据判断项目类型，禁止臆造未出现的技术。可参考文档初探结论，但以源码/配置为准。',
      },
      {
        role: 'user',
        content: `仓库：${repoName}

${surveyContextBlock(survey)}

目录摘要：
${tree}

关键文件：
${sample}

输出 JSON：
{
  "projectType": "一句话专业描述，如「Node/Express REST API + Vue3 SPA」",
  "category": "web_api|fullstack|library|cli|mobile|desktop|monorepo|docs|other",
  "hasHttpApi": true/false,
  "stack": ["主要技术栈…"],
  "summary": "2～4 句项目定位说明"
}`,
      },
    ],
    modelId
  );

  try {
    const parsed = extractJsonObject(text) as ProjectProfile;
    return {
      projectType: parsed.projectType || `${repoName} 软件项目`,
      category: parsed.category || 'other',
      hasHttpApi: Boolean(parsed.hasHttpApi) || heuristicHasApi(files),
      stack: Array.isArray(parsed.stack) ? parsed.stack.slice(0, 12).map(String) : [],
      summary: parsed.summary || survey?.preliminarySummary || '',
    };
  } catch {
    return {
      projectType: `${repoName} 软件项目`,
      category: 'other',
      hasHttpApi: heuristicHasApi(files),
      stack: [],
      summary:
        survey?.preliminarySummary ||
        '未能从模型解析项目类型，已按源码启发式判断是否含 HTTP API。',
    };
  }
}

function mergeFeatures(
  base: FeatureExploration['features'],
  more: FeatureExploration['features']
) {
  const map = new Map<string, FeatureExploration['features'][0]>();
  for (const f of [...base, ...more]) {
    const key = f.name.trim().toLowerCase();
    if (!key) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, f);
      continue;
    }
    map.set(key, {
      name: prev.name,
      description: f.description.length > prev.description.length ? f.description : prev.description,
      howItWorks:
        (f.howItWorks?.length || 0) > (prev.howItWorks?.length || 0)
          ? f.howItWorks
          : prev.howItWorks,
      evidencePaths: [...new Set([...prev.evidencePaths, ...f.evidencePaths])].slice(0, 12),
    });
  }
  return [...map.values()];
}

export async function exploreFeatures(
  repoName: string,
  files: RepoFile[],
  profile: ProjectProfile,
  modelId: string,
  onProgress?: ProgressFn,
  survey?: DocSurvey | null
): Promise<FeatureExploration> {
  const ordered = orderByPrefer(
    files,
    /(README|src\/|apps\/|pages\/|views\/|routes?\/|services?\/)/i
  );
  const batches = chunkFiles(ordered, EXPLORE_BATCH);
  let features: FeatureExploration['features'] = [];
  const notes: string[] = [];

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    await onProgress?.(
      `功能探索批次 ${i + 1}/${batches.length}（本批 ${batch.length} 文件，累计功能 ${features.length}）`
    );
    const sample = formatSnippets(batch, 1800);
    try {
      const text = await completeChat(
        [
          {
            role: 'system',
            content:
              '你是产品与工程双重视角的分析 Agent。只输出 JSON。功能必须可被本批源码路径佐证；禁止臆造。每个功能除「是什么」外，尽量写清「怎么实现的」（入口/流程/关键结构）。',
          },
          {
            role: 'user',
            content: `仓库：${repoName}
项目类型：${profile.projectType}
这是第 ${i + 1}/${batches.length} 批源码（全量分批深度探索；请核实并补充文档初探中的功能暗示）。
${surveyContextBlock(survey)}
已识别功能名（勿重复，可补充细节与实现机制）：${features.map((f) => f.name).join('、') || '（无）'}

源码：
${sample}

输出：
{
  "features": [
    {
      "name": "功能名",
      "description": "用户可感知的能力与边界",
      "howItWorks": "实现要点：入口文件/函数、主流程、关键数据结构或配置（证据不足写「源码未体现」）",
      "evidencePaths": ["path"]
    }
  ],
  "notes": "本批备注"
}`,
          },
        ],
        modelId
      );
      const parsed = extractJsonObject(text) as {
        features?: FeatureExploration['features'];
        notes?: string;
      };
      if (Array.isArray(parsed.features)) {
        features = mergeFeatures(
          features,
          parsed.features.slice(0, 30).map((f) => ({
            name: String(f.name || '未命名功能'),
            description: String(f.description || ''),
            howItWorks: f.howItWorks ? String(f.howItWorks) : undefined,
            evidencePaths: Array.isArray(f.evidencePaths)
              ? f.evidencePaths.map(String).slice(0, 8)
              : [],
          }))
        );
      }
      if (parsed.notes) notes.push(String(parsed.notes));
    } catch (e) {
      notes.push(`批次 ${i + 1} 解析失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return {
    complete: true,
    features,
    notes: `已覆盖全部 ${files.length} 个源码文件（${batches.length} 批）。${notes.filter(Boolean).join('；')}`.slice(
      0,
      800
    ),
  };
}

function mergeModules(
  base: ArchitectureExploration['keyModules'],
  more: ArchitectureExploration['keyModules']
) {
  const map = new Map<string, ArchitectureExploration['keyModules'][0]>();
  for (const m of [...base, ...more]) {
    const key = m.name.trim().toLowerCase();
    if (!key) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, m);
      continue;
    }
    map.set(key, {
      name: prev.name,
      responsibility:
        m.responsibility.length > prev.responsibility.length
          ? m.responsibility
          : prev.responsibility,
      path: m.path || prev.path,
      isCore: Boolean(prev.isCore || m.isCore),
    });
  }
  return [...map.values()];
}

export async function exploreArchitecture(
  repoName: string,
  files: RepoFile[],
  profile: ProjectProfile,
  modelId: string,
  onProgress?: ProgressFn,
  survey?: DocSurvey | null
): Promise<ArchitectureExploration> {
  const ordered = orderByPrefer(
    files,
    /(src\/|apps\/|packages\/|server|client|middleware|db|config|main\.|index\.)/i
  );
  const batches = chunkFiles(ordered, EXPLORE_BATCH);
  let overview = '';
  let layers: string[] = [];
  let keyModules: ArchitectureExploration['keyModules'] = [];
  let dataFlow = '';
  const notes: string[] = [];

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    await onProgress?.(
      `架构探索批次 ${i + 1}/${batches.length}（本批 ${batch.length} 文件，累计模块 ${keyModules.length}）`
    );
    const sample = formatSnippets(batch, 1800);
    try {
      const text = await completeChat(
        [
          {
            role: 'system',
            content:
              '你是系统架构师。只输出 JSON。描述分层与模块；禁止幻觉组件名。可在已有结论上补充。务必标出内核/核心引擎类模块（isCore=true），例如调度器、运行时、主循环、框架底座、消息总线等。',
          },
          {
            role: 'user',
            content: `仓库：${repoName}
类型：${profile.projectType}
技术栈：${profile.stack.join(', ') || '未知'}
批次 ${i + 1}/${batches.length}（全量分批深度探索）。
${surveyContextBlock(survey)}

已有总览：${overview || '（空）'}
已有分层：${layers.join(' → ') || '（空）'}
已有模块：${keyModules.map((m) => m.name).join('、') || '（空）'}

源码：
${sample}

输出：
{
  "overview": "架构总览（可 refinement）",
  "layers": ["…"],
  "keyModules": [{ "name": "", "responsibility": "", "path": "入口或目录", "isCore": false }],
  "dataFlow": "请求/数据如何流转",
  "notes": "本批备注；指出疑似内核模块"
}`,
          },
        ],
        modelId
      );
      const parsed = extractJsonObject(text) as Partial<ArchitectureExploration> & {
        notes?: string;
      };
      if (parsed.overview && String(parsed.overview).length > overview.length) {
        overview = String(parsed.overview);
      } else if (parsed.overview && !overview) {
        overview = String(parsed.overview);
      }
      if (Array.isArray(parsed.layers) && parsed.layers.length) {
        layers = [...new Set([...layers, ...parsed.layers.map(String)])].slice(0, 16);
      }
      if (Array.isArray(parsed.keyModules)) {
        keyModules = mergeModules(
          keyModules,
          parsed.keyModules.slice(0, 24).map((m) => ({
            name: String(m.name || ''),
            responsibility: String(m.responsibility || ''),
            path: m.path ? String(m.path) : undefined,
            isCore: Boolean(m.isCore),
          }))
        );
      }
      if (parsed.dataFlow && String(parsed.dataFlow).length > dataFlow.length) {
        dataFlow = String(parsed.dataFlow);
      }
      if (parsed.notes) notes.push(String(parsed.notes));
    } catch (e) {
      notes.push(`批次 ${i + 1} 解析失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return {
    complete: true,
    overview,
    layers,
    keyModules,
    dataFlow,
    notes: `已覆盖全部 ${files.length} 个源码文件（${batches.length} 批）。${notes.filter(Boolean).join('；')}`.slice(
      0,
      800
    ),
  };
}

function mergeEndpoints(base: ApiEndpointDoc[], more: ApiEndpointDoc[]) {
  const map = new Map<string, ApiEndpointDoc>();
  for (const e of [...base, ...more]) {
    const key = `${e.method.toUpperCase()} ${e.path}`;
    if (!e.path) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, e);
      continue;
    }
    map.set(key, {
      ...prev,
      summary: e.summary.length > prev.summary.length ? e.summary : prev.summary,
      auth: e.auth || prev.auth,
      request: {
        pathParams: e.request.pathParams || prev.request.pathParams,
        query: e.request.query || prev.request.query,
        headers: e.request.headers || prev.request.headers,
        body: e.request.body || prev.request.body,
      },
      response: {
        success: e.response.success || prev.response.success,
        errors: e.response.errors || prev.response.errors,
      },
      evidencePath: e.evidencePath || prev.evidencePath,
    });
  }
  return [...map.values()];
}

export async function exploreApis(
  repoName: string,
  files: RepoFile[],
  profile: ProjectProfile,
  modelId: string,
  onProgress?: ProgressFn
): Promise<ApiExploration> {
  if (!profile.hasHttpApi) {
    return {
      complete: true,
      skipped: true,
      endpoints: [],
      notes: '未检测到 HTTP API，已跳过接口文档分析',
    };
  }

  // 优先路由文件，但仍扫完全部批次以免漏接口
  const ordered = orderByPrefer(
    files,
    /(routes?|controllers?|api|openapi|swagger|handler|endpoint|\.proto)/i
  );
  const batches = chunkFiles(ordered, Math.max(12, Math.floor(EXPLORE_BATCH * 0.75)));
  let endpoints: ApiEndpointDoc[] = [];
  let basePath: string | undefined;
  const notes: string[] = [];

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    await onProgress?.(
      `API 探索批次 ${i + 1}/${batches.length}（本批 ${batch.length} 文件，累计接口 ${endpoints.length}）`
    );
    const sample = formatSnippets(batch, 2500);
    try {
      const text = await completeChat(
        [
          {
            role: 'system',
            content:
              '你是 API 文档工程师。只输出 JSON。必须根据源码写出 method、path、入参、出参；不确定写「源码未体现」。禁止编造不存在的接口。',
          },
          {
            role: 'user',
            content: `仓库：${repoName}
项目：${profile.projectType}
批次 ${i + 1}/${batches.length}。已发现接口：${endpoints
              .slice(0, 40)
              .map((e) => `${e.method} ${e.path}`)
              .join(', ') || '（无）'}

源码：
${sample}

输出：
{
  "basePath": "/api 或 null",
  "endpoints": [
    {
      "method": "GET|POST|PUT|PATCH|DELETE",
      "path": "/api/...",
      "summary": "一句话说明",
      "auth": "鉴权方式或 源码未体现",
      "request": {
        "pathParams": "…",
        "query": "字段: 类型/说明",
        "headers": "…",
        "body": "JSON 字段说明"
      },
      "response": {
        "success": "成功响应字段",
        "errors": "错误码/结构"
      },
      "evidencePath": "源码路径"
    }
  ],
  "notes": "本批备注"
}`,
          },
        ],
        modelId
      );
      const parsed = extractJsonObject(text) as {
        basePath?: string;
        endpoints?: ApiEndpointDoc[];
        notes?: string;
      };
      if (parsed.basePath && !basePath) basePath = String(parsed.basePath);
      if (Array.isArray(parsed.endpoints)) {
        endpoints = mergeEndpoints(
          endpoints,
          parsed.endpoints.slice(0, 50).map((e) => ({
            method: String(e.method || 'GET').toUpperCase(),
            path: String(e.path || ''),
            summary: String(e.summary || ''),
            auth: e.auth ? String(e.auth) : undefined,
            request: {
              pathParams: e.request?.pathParams ? String(e.request.pathParams) : undefined,
              query: e.request?.query ? String(e.request.query) : undefined,
              headers: e.request?.headers ? String(e.request.headers) : undefined,
              body: e.request?.body ? String(e.request.body) : undefined,
            },
            response: {
              success: e.response?.success ? String(e.response.success) : undefined,
              errors: e.response?.errors ? String(e.response.errors) : undefined,
            },
            evidencePath: String(e.evidencePath || ''),
          }))
        );
      }
      if (parsed.notes) notes.push(String(parsed.notes));
    } catch (e) {
      notes.push(`批次 ${i + 1} 解析失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return {
    complete: true,
    skipped: false,
    basePath,
    endpoints: endpoints.filter((e) => e.path),
    notes: `已覆盖全部 ${files.length} 个源码文件（${batches.length} 批），识别 ${endpoints.length} 个接口。${notes.filter(Boolean).join('；')}`.slice(
      0,
      800
    ),
  };
}

/** 针对架构中的内核/关键模块：深挖「怎么实现的」 */
export async function exploreImplementations(
  repoName: string,
  files: RepoFile[],
  profile: ProjectProfile,
  architecture: ArchitectureExploration,
  modelId: string,
  onProgress?: ProgressFn
): Promise<ImplementationExploration> {
  const ranked = [...architecture.keyModules]
    .filter((m) => m.name)
    .sort((a, b) => Number(Boolean(b.isCore)) - Number(Boolean(a.isCore)));

  // 内核优先，最多深潜 16 个模块（时间换深度）
  const targets = ranked.slice(0, 16);
  if (!targets.length) {
    // 无模块列表时：对入口/core 路径做一轮总览式实现探索
    const coreFiles = orderByPrefer(
      files,
      /(core|kernel|runtime|engine|main\.|index\.|app\.)/i
    ).slice(0, EXPLORE_BATCH);
    if (!coreFiles.length) {
      return {
        complete: true,
        modules: [],
        notes: '架构阶段未识别到可深潜模块',
      };
    }
    targets.push({
      name: '核心入口与运行路径',
      responsibility: '仓库入口与疑似核心逻辑',
      path: coreFiles[0]?.path,
      isCore: true,
    });
  }

  const modules: ModuleImplementation[] = [];
  const notes: string[] = [];

  for (let i = 0; i < targets.length; i++) {
    const mod = targets[i];
    await onProgress?.(
      `实现深潜 ${i + 1}/${targets.length}：${mod.name}${mod.isCore ? '（内核/核心）' : ''}`
    );

    const pathHint = (mod.path || mod.name).replace(/\\/g, '/');
    const related = files
      .filter((f) => {
        const p = f.path.toLowerCase();
        const hint = pathHint.toLowerCase();
        if (hint && (p.includes(hint) || p.startsWith(hint.replace(/\/[^/]+$/, '/')))) return true;
        const tokens = mod.name.toLowerCase().split(/[\s_/-]+/).filter((t) => t.length > 2);
        return tokens.some((t) => p.includes(t));
      })
      .slice(0, 18);

    const evidence =
      related.length > 0
        ? related
        : orderByPrefer(files, /(core|kernel|runtime|engine|src\/)/i).slice(0, 12);

    const sample = formatSnippets(evidence, 2800);
    try {
      const text = await completeChat(
        [
          {
            role: 'system',
            content:
              '你是资深实现分析 Agent。只输出 JSON。必须根据源码说明「这个模块/内核是怎么实现的」：入口、关键符号、状态/算法、调用关系。禁止编造不存在的类/函数；不确定写「源码未体现」。',
          },
          {
            role: 'user',
            content: `仓库：${repoName}
项目类型：${profile.projectType}
技术栈：${profile.stack.join(', ') || '未知'}

待深潜模块：
- 名称：${mod.name}
- 是否内核/核心：${mod.isCore ? '是' : '否'}
- 职责（架构阶段）：${mod.responsibility}
- 路径提示：${mod.path || '无'}

相关源码：
${sample}

请回答「它是怎么做的」，输出：
{
  "name": "${mod.name}",
  "isCore": ${mod.isCore ? 'true' : 'false'},
  "role": "一句话角色",
  "entryPoints": ["入口文件或函数"],
  "mechanism": "实现机制（初始化、主流程、关键状态/算法、错误处理；分点写清）",
  "keySymbols": ["关键类/函数/类型名（必须出现在证据中）"],
  "callFlow": "典型调用/数据流（A→B→C）",
  "evidencePaths": ["path"]
}`,
          },
        ],
        modelId
      );
      const parsed = extractJsonObject(text) as Partial<ModuleImplementation>;
      modules.push({
        name: String(parsed.name || mod.name),
        isCore: Boolean(parsed.isCore ?? mod.isCore),
        role: String(parsed.role || mod.responsibility || ''),
        entryPoints: Array.isArray(parsed.entryPoints)
          ? parsed.entryPoints.map(String).slice(0, 12)
          : [],
        mechanism: String(parsed.mechanism || '源码未体现足够实现细节'),
        keySymbols: Array.isArray(parsed.keySymbols)
          ? parsed.keySymbols.map(String).slice(0, 20)
          : [],
        callFlow: String(parsed.callFlow || ''),
        evidencePaths: Array.isArray(parsed.evidencePaths)
          ? parsed.evidencePaths.map(String).slice(0, 12)
          : evidence.map((f) => f.path).slice(0, 8),
      });
    } catch (e) {
      notes.push(`${mod.name} 深潜失败：${e instanceof Error ? e.message : String(e)}`);
      modules.push({
        name: mod.name,
        isCore: Boolean(mod.isCore),
        role: mod.responsibility,
        entryPoints: mod.path ? [mod.path] : [],
        mechanism: '本模块实现深潜解析失败',
        keySymbols: [],
        callFlow: '',
        evidencePaths: mod.path ? [mod.path] : [],
      });
    }
  }

  return {
    complete: true,
    modules,
    notes: `已对 ${modules.length} 个模块做实现深潜（内核优先）。${notes.filter(Boolean).join('；')}`.slice(
      0,
      800
    ),
  };
}

export function explorationToMemory(exp: RepoExploration): string {
  const feat = exp.features.features
    .map(
      (f) =>
        `- ${f.name}: ${f.description}${f.howItWorks ? `｜实现：${f.howItWorks}` : ''}`
    )
    .join('\n');
  const mods = exp.architecture.keyModules
    .map(
      (m) =>
        `- ${m.name}${m.isCore ? '【内核】' : ''}: ${m.responsibility}${m.path ? ` (${m.path})` : ''}`
    )
    .join('\n');
  const impls = (exp.implementations?.modules || [])
    .map(
      (m) =>
        `- ${m.name}${m.isCore ? '【内核】' : ''}: ${m.mechanism.slice(0, 400)}｜流程：${m.callFlow}｜符号：${m.keySymbols.join(', ')}`
    )
    .join('\n');
  const apis = exp.api.skipped
    ? '（无 HTTP API）'
    : exp.api.endpoints
        .slice(0, 80)
        .map((e) => `- ${e.method} ${e.path}: ${e.summary}`)
        .join('\n');
  return `【文档初探${exp.survey?.complete ? '完毕' : '未做'}】来源=${exp.survey?.source ?? '-'}；README=${exp.survey?.hasReadme ? '有' : '无'}
摘要：${exp.survey?.preliminarySummary || '（空）'}
暗示功能：${exp.survey?.hintedFeatures?.join('、') || '无'}
暗示架构：${exp.survey?.hintedArchitecture || '无'}
待深挖：${exp.survey?.openQuestions?.join('；') || '无'}

【项目类型】${exp.profile.projectType}
【技术栈】${exp.profile.stack.join(', ') || '未知'}
【功能探索${exp.features.complete ? '完毕' : '未完毕'}】共 ${exp.features.features.length} 项
${feat || '（空）'}
备注：${exp.features.notes}

【架构探索${exp.architecture.complete ? '完毕' : '未完毕'}】
总览：${exp.architecture.overview}
分层：${exp.architecture.layers.join(' → ')}
模块：
${mods || '（空）'}
数据流：${exp.architecture.dataFlow}
备注：${exp.architecture.notes}

【实现深潜${exp.implementations?.complete ? '完毕' : '未完毕'}】共 ${exp.implementations?.modules?.length || 0} 个模块
${impls || '（空）'}
备注：${exp.implementations?.notes || ''}

【API 探索${exp.api.skipped ? '跳过' : exp.api.complete ? '完毕' : '未完毕'}】共 ${exp.api.endpoints.length} 个
${apis}
备注：${exp.api.notes}`;
}

export function renderFeaturesMarkdown(exp: FeatureExploration, profile: ProjectProfile): string {
  const rows = exp.features
    .map(
      (f) => `### ${f.name}

${f.description}

#### 如何实现

${f.howItWorks || '_本功能实现机制在源码探索中未完整体现_'}

**证据路径**：${f.evidencePaths.map((p) => `\`${p}\``).join('、') || '源码未明确列出'}
`
    )
    .join('\n');
  return `> 项目类型：${profile.projectType}  
> 功能探索状态：${exp.complete ? '已完成全量分批探索' : '尚未完全探索完毕'}  
> ${exp.notes || ''}

${profile.summary ? `## 产品定位\n\n${profile.summary}\n` : ''}

## 功能清单

${rows || '_源码证据不足以列出稳定功能清单_'}
`;
}

export function renderArchitectureMarkdown(
  exp: ArchitectureExploration,
  profile: ProjectProfile,
  implementations?: ImplementationExploration
): string {
  const mods = exp.keyModules
    .map(
      (m) =>
        `| ${m.name}${m.isCore ? ' ⭐内核' : ''} | ${m.responsibility} | ${m.path ? `\`${m.path}\`` : '-'} |`
    )
    .join('\n');

  const implSection =
    implementations?.modules?.length
      ? `## 内核与关键模块如何实现

${implementations.modules
  .map(
    (m) => `### ${m.name}${m.isCore ? '（内核/核心）' : ''}

${m.role}

#### 实现机制

${m.mechanism}

#### 入口

${m.entryPoints.map((p) => `- \`${p}\``).join('\n') || '_源码未体现_'}

#### 关键符号

${m.keySymbols.map((s) => `\`${s}\``).join('、') || '_源码未体现_'}

#### 调用/数据流

${m.callFlow || '_源码未体现_'}

**证据**：${m.evidencePaths.map((p) => `\`${p}\``).join('、') || '_无_'}
`
  )
  .join('\n')}

> ${implementations.notes || ''}
`
      : '';

  return `> 项目类型：${profile.projectType}  
> 技术栈：${profile.stack.join('、') || '源码未完整体现'}  
> 架构探索状态：${exp.complete ? '已完成全量分批探索' : '尚未完全探索完毕'}  
> ${exp.notes || ''}

## 总览

${exp.overview || '_源码未体现足够架构信息_'}

## 分层

${exp.layers.map((l) => `- ${l}`).join('\n') || '_未识别分层_'}

## 关键模块

| 模块 | 职责 | 路径 |
|------|------|------|
${mods || '| - | - | - |'}

## 数据流

${exp.dataFlow || '_源码未体现_'}

${implSection}
`;
}

export function renderApiMarkdown(exp: ApiExploration, profile: ProjectProfile): string {
  if (exp.skipped) {
    return `> 项目类型：${profile.projectType}

本仓库**未检测到**可文档化的 HTTP API（或判定为库/CLI 等非服务形态）。${exp.notes}
`;
  }
  const blocks = exp.endpoints
    .map((e) => {
      const req = [
        e.request.pathParams ? `- **Path**：${e.request.pathParams}` : '',
        e.request.query ? `- **Query**：${e.request.query}` : '',
        e.request.headers ? `- **Headers**：${e.request.headers}` : '',
        e.request.body ? `- **Body**：${e.request.body}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const res = [
        e.response.success ? `- **成功**：${e.response.success}` : '',
        e.response.errors ? `- **错误**：${e.response.errors}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return `### \`${e.method} ${e.path}\`

${e.summary}

- **鉴权**：${e.auth || '源码未体现'}
- **证据**：\`${e.evidencePath || '源码未体现'}\`

#### 入参

${req || '_源码未体现具体入参_'}

#### 出参

${res || '_源码未体现具体出参_'}
`;
    })
    .join('\n');

  return `> 项目类型：${profile.projectType}  
> Base Path：${exp.basePath || '源码未统一体现'}  
> API 探索状态：${exp.complete ? '已完成全量分批探索' : '尚未完全探索完毕'}  
> ${exp.notes || ''}

## 接口列表

${blocks || '_未能从源码稳定抽取接口_'}
`;
}
