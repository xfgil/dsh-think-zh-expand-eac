// @ts-nocheck
// 本文件是 zh-tools（工具描述中文改写表）的 TS 单真源，由 lib/zh-tools.js 同步而来。
// 整文件关闭类型检查：它是纯数据 + 纯函数，运行时行为由 test/host-smoke.mjs 覆盖。
// 单真源：lib/zh-tools.js 由 tsc 从本文件生成，不要手改产物。
/**
 * 工具描述的中文改写表（由 prompt-i18n/merge-tools.mjs 生成，请勿手工编辑）。
 *
 * 只含 description 文本；工具名、参数名、JSON Schema 一律不动。
 * 生成时间：2026-10-15T03:05:14.706Z
 * 条目数：66
 *
 * 防呆设计：TOOL_EN 记录 dump 时的英文原文，rewriteTools 只在当前描述与它
 * 逐字一致时才替换 —— 宿主升级导致描述一变就自动退回英文原文，旧译文永
 * 远不会覆盖新语义。
 */

/** 工具名 -> 中文描述。 */
export const TOOL_ZH = {
  "acp_cache": "提示词缓存对账：总账（总输入/已缓存/输出，总体命中率），把每个请求的未命中拆分为新内容 / 压缩重付 / 上游 TTL 或客户端重写（无法归因的稳定前缀未命中），外加每个 fold 的经济性（盈亏平衡轮次 vs 实测节奏）。默认输出精简摘要（仅总计 + 结论 + 异常）；传 detail=\"full\" 可获得每个 fold 和每个明细项。只读。在被问及缓存命中、缓存失效或压缩成本时调用。",
  "acp_status": "显示上下文用量和可压缩范围。无参数 = 概览。用于找出下一步该压缩什么。",
  "advanced_search": "带可选时间过滤的网页搜索。当用户想要特定时间窗口内的结果（例如 'last week'、'this month'）或你需要强制指定某个引擎时使用。它会像 web_search 一样自动在各引擎之间回退。",
  "ask_user_question": "当你在继续之前需要确认、选择或缺失的信息时，向用户提出一个简洁的问题。",
  "cache_search": "对 research 工具此前抓取的页面做全文搜索（持久化的本地缓存，条目最长 7 天）。用于在不重新抓取的情况下重新找到早前的研究材料。",
  "compress": "用你自己编写的、由其 refs 标识的自包含摘要替换已消耗的对话区间。首选写法：content = 一个纯字符串承载所有区间 —— 每个块以它的 'm00150–m00220 optional topic' 标题行开头，其后跟该块的摘要（一个合法的 JSON 字符串 —— 内部引号 \\\"、换行符 \\n；对于会把数组字符串化的网关，也接受把 JSON 编码的数组作为该字符串）。同样接受：content 数组中的对象条目 {startId,endId,summary,topic?}，以及不带 content 的扁平单区间调用 {startId,endId,summary,topic?}。把多个区间批量放进一次调用 —— 不要拆成每个区间一次调用。在内容确实已被消耗时使用。必需 —— 不带 content 或扁平区间字段的 compress 无效。",
  "create_goal": "创建一个持久化目标，使本会话在自动续轮之间持续推进。当直接的人类请求是一个长期运行的目标时使用它，即使用户没有说「目标」；不适用于单轮工作。",
  "decompress": "恢复之前被压缩的内容。当你需要压缩时丢失的确切细节时使用。默认向上恢复一层。用 full:true 一直恢复到原始消息。用 toFile 把内容写入文件，而不是让上下文膨胀。传 imageRef（一个 mNNNNN ref）可把被剥离/折叠的图片的原始像素恢复到文件，你用 read 工具打开该文件；imageRef:\"list\" 显示当前可恢复的内容。",
  "edit": "通过替换字面文本编辑一个现有的 UTF-8 文本文件。",
  "exit_plan_mode": "仅在 plan mode 下使用。向用户展示你的计划以供审阅，并在获批后离开 plan mode。用户可能批准（从你的下一步起执行该计划）或继续规划——他们的反馈会通过工具结果返回；据此修改并再次展示。",
  "free_search_test": "测试每一个已配置的 web 搜索引擎并报告哪些可用。用它来验证引擎可用性、诊断搜索失败，或检查某个 API key 是否已配置。",
  "get_goal": "读取当前会话目标，包括 update_goal 所需的 id 和 revision。",
  "glob": "查找路径匹配某个 glob 模式的文件，而不是目录，包括隐藏文件和被忽略的文件。按修改时间顺序最多返回 100 条路径；结果更多时会保留最前面的路径并报告完整列表保存的位置。",
  "grep": "用 ripgrep 正则表达式搜索文件内容。返回带行号的匹配行，按文件分组。最多返回 250 条匹配；结果更多时会报告完整匹配列表的保存位置。",
  "interrupt_agent": "请求一个 subagent 停止其当前工作。此调用返回时不会等待它停止。你之后可以用 send_message 继续某个直接子智能体的对话。它启动的 subagent 会继续运行。",
  "job_kill": "请求取消一个正在运行的后台作业。",
  "job_list": "列出你的后台作业（运行中和已结束的），含其 id、kind 和状态。",
  "job_output": "读取一个后台作业：对 stream 作业是自上次读取以来的输出，对已完成的 final-output 作业是其结果。",
  "list_agents": "列出你启动的子智能体，包含它们的 ids、labels 和 status。running 表示它正在工作；inactive 表示它当前没有工作。子智能体结束时会通知你；无需反复检查它的状态。使用 send_message 继续对话。",
  "load_workspace_dependencies": "获取打包的 Python 和库目录的绝对路径，以及打包的 Python 发行版版本。当 payload 提供时，Node.js 和 pnpm 的路径也会包含在内。Python 包含 numpy、pandas、python-docx、python-pptx、openpyxl、Pillow、lxml 和 XlsxWriter。除非用户或工作区指令选择了另一个环境，否则处理 Office 文件就用这些库。当返回 Node.js 和 pnpm 路径时，用那个 Node 可执行文件和 pnpm 脚本路径来运行 pnpm。这不会改变 PATH 或包管理器设置。",
  "mnemon_document_create": "创建一个新的托管项目 Document，不更新也不归档现有文档。先搜索并跳过重复项；只保存实质性的、新的、可复用的项目知识，并引用相关 document ids。容量耗尽会拒绝创建并保留现有文档。",
  "mnemon_document_manage": "通过 Mnemon Documents 控制平面创建或更新一个受管理的项目 Document。用于大量可复用的项目知识，而不是用户画像偏好、例行进度、原始对话记录、机密或小型热记忆事实。源路径是工作区内的引用，永远不会被编辑。只有在根请求下才允许 archive，且会先通过一个隔离的 subagent 写入持久的 Mnemon 冷引用。",
  "mnemon_document_search": "在持久 Recall 之前，对项目范围内的托管 Documents 执行一次聚焦搜索。Host 每个执行 Agent 轮次只允许一次 Documents 查询；并行调用共享该名额，而子轮次拥有独立预算。结果包含有界的、限于该查询的证据，而不是完整记录。除非某个已知归档引用需要它们，否则冷归档会被排除。",
  "mnemon_forget": "仅当某条 insight 的 provider 报告 capabilities.forget=true（目前为 Mnemon Native soft-delete）时，才按精确 id 遗忘该条 insight。这是一个破坏性的语义操作；仅在用户明确要求或该 insight 被确认已过时或错误时使用。",
  "mnemon_link": "在一个 Memory Space 中的两条已知 insight 之间创建带类型的双向关系。仅当其 provider 报告 capabilities.link=true（目前为 Mnemon Native）、该关系能改善未来的召回、且两个 ids 都已通过 recall 或图遍历验证时才使用。",
  "mnemon_memory_bodies": "查看一个有界的 Memory Space 目录，包含 ids、routing、capabilities、activation 和 health；paths、settings 和 statistics 会被省略。仅用于显式的空间检查或管理，或在依赖 capability 的写入之前使用。绝不要用它来路由 Recall：省略 memoryBodyIds，mnemon_recall 会搜索每一个 pinned 活动空间。",
  "mnemon_memory_body_create": "在用户配置的持久化策略下创建一个新的隔离 Memory Space。先检查 mnemon_memory_bodies.persistenceStrategy。在 manual 模式下由宿主固定 Provider。在 automatic 模式下，只从该策略中选择一个符合条件且已配置的 Provider，并提供简洁的理由和置信度；宿主会校验每一条硬性规则并注入已保存的连接设置。绝不要臆造凭据或端点。仅用于一个独特且反复出现的持久作用域，然后用 mnemon_remember 写入符合条件的 insight，该写入会激活它。",
  "mnemon_memory_body_merge": "通过导入把完整的 Mnemon Native 源 Memory Spaces 非破坏性地合并到一个 Mnemon Native 目标中，保留持久节点和带类型的图边。外部 provider 不可合并。仅在确认存在实质性范围重叠或用户要求整合后才使用。源数据库会被保留，默认只是停用。",
  "mnemon_memory_body_update": "更新 Memory Space 的 name、routing description 或激活状态。激活只控制读取。请保守使用；对于普通的手动激活更改，优先使用面向用户的开关。",
  "mnemon_recall": "仅当当前问题需要历史记录时，才从本轮 pinned MemorySource 中召回有界的持久证据。Host 允许一次初始查询加一次由 LLM 选择的其他查询作为细化，共用同一个证据信封，校验 Memory Spaces，忽略脆弱的语义过滤条件，并对重复查询进行重放。省略 memoryBodyIds 可搜索每一个 pinned 活动空间。",
  "mnemon_related": "遍历本轮 mnemon_recall 已准入的一条 insight。每轮最多允许一次遍历；仅当拥有该 insight 的 Memory Space 报告 capabilities.related=true 且图邻居确实有帮助时才使用。OpenViking 目前不支持该操作。",
  "mnemon_remember": "在选定的、由 provider 支持的 Memory Space 中归档一条持久洞察。常规的新的热记忆属于 mnemon_runtime_memory；只有当明确需要长期持久化或运行期容量迁移时，才使用直接归档。选择最窄的现有 space，先在其中搜索，确认 capabilities.remember=true，然后等待 provider 回执。精确写入需要已确认的持久化；使用语义抽取的 provider 可能如实返回 skipped。不要倾倒转录、临时进度、例行观察或仓库里显而易见的事实。",
  "mnemon_runtime_memory": "维护注入未来轮次的紧凑热记忆。只写入用户提供或纠正的、新的可复用事实，或用户明确要求保存的信息。绝不要复制、提升或总结 Documents、Recall 或 Related 返回的证据，除非用户明确要求保存那份确切的证据；回答只读问题必须保持只读。add 创建一个独立事实；replace 纠正或合并一条唯一匹配的条目；remove 只用于被明确撤回、已过时或错误的条目。target=user 只用于描述用户是谁；target=memory 用于项目/环境/决策/教训。跳过问题、猜测、助手自述的断言、临时进度、已完成工作的日志、原始转储、机密、可重新发现的事实，以及 skill 已覆盖的指引。本工具只写运行期 MEMORY.md 和 USER.md；容量归档与压缩是自动的。可选的 branches（git 分支名，仅限 target=memory）让某条条目只在那些分支上的会话中投影：用它承载分支特定的决策与实验，新增的分支作用域条目要打上快照头部报告的 git 分支标签，跨分支事实则省略它；replace 时空列表会清除该作用域，省略列表则保留当前作用域。",
  "mnemon_status": "检查记忆 provider 集成与 Memory Spaces 的有界健康摘要。仅在某个记忆操作失败或用户询问记忆健康状况时使用；完整 paths、settings、directories 以及每个 Space 的 statistics 留在 control plane 中。",
  "mnemon_subagent_result": "记录一个 Mnemon 委派结果。子智能体必须使用其完成指令中给出的当前 requestId 和 result schema。",
  "mnemon_view_action": "执行当前 MNEMON VIEW ROUTES envelope 中提供的一个确切 Action。Host 在调用时重新检查写入策略与权限，并返回一个 mutation Receipt；一个 offer 本身永远不是授权。",
  "mnemon_view_route": "执行当前 MNEMON VIEW ROUTES 信封中提供的某一条确切的 Route。只使用该信封中存在的 ids；Host 会把请求绑定到其隐藏的 ReadGrant，强制调用/结果/字符预算，并返回 Evidence。",
  "multi_search": "并发搜索多个搜索引擎并合并/去重排序后的结果。用 seenIn 计数做跨源验证。在需要高来源多样性时按需使用，因为它会消耗更多引擎配额。",
  "ops_bash": "在 bash 中运行通用命令、构建、git/gh、管道和脚本；优先使用这个命令执行器而不是 PowerShell。文件操作用文件工具。每次调用都使用一个全新的非登录 shell；显式设置 workdir。对于超过约 1 KB、或包含 heredoc、引号、反斜杠或非 ASCII 文本的脚本，先把脚本写入文件，然后传 script_path，而不是把它嵌在 command 里。短命令和管道用 command。失败的 bash 命令在这里修，不要切换 shell 或混用 PowerShell 语法。输出有界并带溢出路径；删除/移动前先核实绝对目标。仅前台：没有 run_in_background，也没有 job id，所以服务器或监视器会一直占用该调用直到 timeoutMs；后台请用 host pwsh。",
  "ops_glob": "查找路径。优先使用带 ! 排除的 pattern[] 批量；选择 paths 或 details 输出。",
  "ops_grep": "用 ripgrep 搜索内容；glob[] 支持批量过滤器与 ! 排除。用 summary/count/files_with_matches 减少输出。",
  "ops_inspect_local_file": "读取文本范围（优先 files[] 批量，最多 32 个）、已知编码、PDF 文本或 hex。图像：使用宿主 read_image。",
  "ops_replace": "跨文件做机械替换；精确改动请用宿主 edit。应用前先检查 dry-run 结果。",
  "platform_search": "在指定平台（GitHub / V2EX / Bilibili / Reddit / Hacker News / Stack Overflow / Wikipedia / npm / YouTube / Vimeo）上搜索一个查询。返回带标题和摘要的源 URL。当用户询问仓库、代码、论坛帖子、视频、讨论、问答、百科条目或软件包时使用。",
  "present": "把已有文件声明为交付给用户的最终交付物。当用户需要一个单独的文件时使用，尤其是 Office 文档、电子表格和演示文稿；当最终回复已足够时优先用最终回复。用户打开的是当前文件；其内容不会被复制。",
  "pwsh": "执行一条 PowerShell 命令（`pwsh -Command`）并返回其 stdout/stderr。每次调用都在一个全新的 pwsh 进程中运行；请传 `workdir`，不要用 `cd`。路径使用 Windows 原生形式（`C:\\...`）；读取环境变量用 `$env:NAME`。托管的 `$env:DSH_*` 变量暴露当前 harness 的环境事实。过长的输出会被截断到其尾部；完整输出会保存到文件中，并在可用时报告该文件路径。在 Windows 上，被强制杀掉的命令会以 `[exit code: 1]` 结束且不带信号标记——应把它视为一次中断，而不是命令失败。在执行任何删除或移动之前，先确认解析出的绝对目标路径就是你要操作的那个；绝不要对一个未经核对的、计算出来的路径执行该操作。不要给 `$HOME` 这类自动变量赋值；变量名不区分大小写，所以 `$home` 就是同一个只读变量。命令可能在文件沙箱下运行；被阻止的文件操作会报告为 `[sandbox: file access denied under <mode> mode]`，这是一次策略拒绝：不要换一种方式重试。在 Windows 沙箱下，只读模式的 pwsh 运行在 PowerShell ConstrainedLanguage 模式，而 workspace-write 保持在 FullLanguage，除非宿主策略另有规定。在只读模式下，优先使用 cmdlet 和核心类型（`[string]`、`[datetime]`、`[regex]`、`[guid]`）；.NET 静态调用（`[System.IO.*]::`、`[math]::`）、`Add-Type`、COM 对象和反射会以 “only core types” 错误失败。`-f` 格式化、属性访问和核心 cmdlet 可以正常工作。在两种受限模式下，程序都无法打开命名管道，因此通过管道 stdio 捕获另一个程序输出的命令（Node.js 的 `child_process.spawn`/`exec` 使用默认的 `stdio: 'pipe'`）会以 EPERM 失败，而 `stdio: 'inherit'` 和 `stdio: 'ignore'` 的 spawn 可以工作，PowerShell 自身的管道也不受影响。这个 EPERM 就是已记录的边界：不要换一种方式重试该命令——要么把这个确切的命令上报一次，要么重构它以避开捕获输出。",
  "read": "读取一个 UTF-8 文本文件并返回带行号的内容。",
  "read_image": "读取 PNG/JPEG/WebP/GIF 文件并返回图像本身。大图会被自动缩小；不要为了查看图像而安装图像库或创建缩略图。",
  "research": "一次调用完成研究：通过智能引擎路由进行搜索，完整抓取排名靠前的页面，并返回一份 Markdown 简报，包含带日期的来源、每篇文档的正文和 token 估算。当问题需要经过验证的多来源答案时，优先使用它而不是 web_search + web_fetch 链式调用。",
  "schedule_create": "在当前会话中创建一个提醒，当它到期时投递 prompt。只能提供恰好一个定时参数：after_seconds、at、every_seconds、daily、weekly 或 cron。该时区中不存在的本地时间会被跳过；重复的本地时间只触发一次，取较早的那个时刻。停机之后，循环提醒只投递它最近一次错过的触发。投递在崩溃后可能重复。",
  "schedule_delete": "删除当前会话中的一条提醒，激活的或未激活的。删除不会撤回一条已经排队的提醒消息。",
  "schedule_list": "列出当前会话中的激活提醒。",
  "schedule_update": "就地修改一条提醒，保留其 id。提供新的 title、prompt，或最多一个时间参数；省略的字段保持其已存储的值。要更改相对延迟，请新建一条提醒。",
  "search_context": "按关键词搜索已压缩块的摘要。在解压之前使用，以找到正确的块。",
  "send_message": "向一个 agent 发送消息。正在工作的 agent 会在其下一步收到它；空闲的 agent 会用它开启新一轮。返回投递确认，而不是该 agent 的回答。",
  "skill": "加载某个 skill 的完整指令。在对一个名称或明显匹配会话 skill 目录中某个 skill 的任务采取行动之前调用它。",
  "subagent": "把一个自包含的任务委派给 subagent（一个在它自己上下文中工作的独立智能体），以卸载聚焦的、独立的工作 —— 研究、限定范围的实现、一项分析 —— 这样就不会消耗本对话的上下文。subagent 返回的是它的结果，不是它的中间步骤。它默认在后台运行，并返回一个 subagent id，你可以用 `send_message` 继续它；运行结束时你会收到通知。",
  "subagent_fork": "把一个任务委派给继承本对话的 subagent：一个以目前为止所有已完成轮次为种子的子智能体（它看不到当前正在进行中的这一轮）。当子任务建立在本对话的上下文之上时使用 —— 后续分析、评审、续写 —— 而不为工作本身消耗本对话的上下文。你收到的是它的结果，不是它的中间步骤。它默认在后台运行，并返回一个 subagent id，你可以用 `send_message` 继续它；运行结束时你会收到通知。",
  "todo_write": "记录并更新任务清单，用于规划多步骤工作并展示进度；对于琐碎的单步任务请跳过。开始之前，为每个具体步骤添加一条 todo。只要还有工作未完成，就把正在处理的 todo 保持为 `in_progress`，只有在工作并行运行时才保持多个。每个 todo 一完成就立即标记为 `completed`。",
  "update_goal": "更新当前目标。",
  "video_search": "在整个网页上搜索视频（Bing Videos、DuckDuckGo Videos）。返回带标题和元数据的视频 URL。当用户要求查找可观看的视频时使用。要搜索特定站点请使用 platform_search（youtube、vimeo、bilibili）。",
  "weather": "获取某个地点的当前天气与每日预报（通过 Open-Meteo，无需 API key）。当用户询问天气、气温、雨/雪，或某个城市或地点的预报时使用。",
  "web_fetch": "抓取某个具体 HTTP(S) URL 的内容并以文本解码返回。",
  "web_search": "在网上搜索当前信息。返回一个可选的摘要答案和一组来源 URL。",
  "workflow": "运行一段 JavaScript workflow 脚本，以规模化方式编排子智能体。适用于会扇出到许多独立片块的工作——对许多文件做审计、一次迁移、多角度研究、对发现做对抗性验证——在这类场景中，你把编排写成一段脚本，而不是一回合接一回合地委派。\n\n脚本体 hook：\n- `agent(prompt, opts?): Promise<any>` —— 运行一个子智能体直到完成。不带 `opts.schema` 时，它解析为子智能体的最终文本；带 `opts.schema` 时（一个对象为根的 JSON Schema，只使用 type/properties/required/additionalProperties/items/enum/const/oneOf），它解析为经过校验的对象。子智能体失败时解析为 `null`（用 `.filter(Boolean)` 过滤）。其他 opts：`label`（显示用）、`phase`（进度分组），以及独立的 `provider`/`model` LLM 目标覆盖。\n- `pipeline(items, ...stages): Promise<any[]>` —— 让每个条目独立地依次经过各阶段，阶段之间没有屏障（多阶段工作优先用它）。每个阶段接收 `(prev, item, index)`。某个阶段抛出异常会把该条目降为 `null`，并跳过它剩余的阶段。\n- `parallel(thunks): Promise<any[]>` —— 并发运行零参数函数并等待全部完成（一道屏障；仅当某个阶段确实需要前面所有结果汇聚时才使用）。抛异常的 thunk 解析为 `null`。\n- `phase(title)` —— 开始一个进度阶段；`log(message)` —— 叙述进度；`args` —— 本次工具调用的 `args` 输入，原样。\n\n被误用的 hook（参数错误、未知选项、不支持的 schema、触达上限）会终止整个脚本，而不是产生 `null`。脚本没有文件系统、网络、定时器或 Node.js API；干活的是那些智能体。",
  "write": "创建或完全替换一个 UTF-8 文本文件。",
};

/** 工具名 -> 汉化时的英文原文快照（防呆基准，勿改）。 */
export const TOOL_EN = {
  "acp_cache": "Prompt-cache reconciliation: grand ledger (total input/cached/output, overall hit rate) with every request's miss split into new content / compression re-pay / upstream-ttl-or-client-rewrite (unattributed stable-prefix misses), plus per-fold economics (breakeven turns vs measured cadence). Defaults to a compact summary (totals + verdicts + anomalies only); pass detail=\"full\" for every fold and line item. Read-only. Call when asked about cache hits, cache invalidation, or what compression costs.",
  "acp_status": "Show context usage and compressible ranges. No args = overview. Use to find what to compress next.",
  "advanced_search": "Search the web with optional time filtering. Use when the user wants results from a specific time window (e.g. 'last week', 'this month') or when you need to force a specific engine. Falls back across engines automatically just like web_search.",
  "ask_user_question": "Ask the user a concise question when you need confirmation, a choice, or missing information before proceeding.",
  "cache_search": "Full-text search over pages previously fetched by the research tool (persistent local cache, entries up to 7 days old). Use to re-find earlier research material without re-fetching.",
  "compress": "Replace consumed conversation ranges with self-contained summaries you write, identified by their refs. PREFERRED form: content = ONE plain string holding ALL ranges — each block starts with its 'm00150–m00220 optional topic' header line followed by that block's summary (a valid JSON string — internal quotes \\\", newlines \\n; a JSON-encoded array as that string is also accepted for gateways that stringify arrays). Also accepted: object entries {startId,endId,summary,topic?} in the content array, and a flat single-range call {startId,endId,summary,topic?} without content. Batch multiple ranges into ONE call — do not split into one call per range. Use when content is genuinely consumed. REQUIRED — compress without content or flat range fields is invalid.",
  "create_goal": "Create a persisted goal that keeps this session working across automatic continuation rounds. Use it when the direct human request is a long-running objective, even if the user did not say \"goal\"; not for single-turn work.",
  "decompress": "Restores previously compressed content. Use when you need exact details lost in compression. By default restores one tier up. Use full:true for all the way to original messages. Use toFile to write to file instead of inflating context. Pass imageRef (an mNNNNN ref) to restore a stripped/folded image's original pixels to a file you open with the read tool; imageRef:\"list\" shows what is restorable.",
  "edit": "Edit an existing UTF-8 text file by replacing literal text.",
  "exit_plan_mode": "Use only in plan mode. Present your plan for the user's review and, on approval, leave plan mode. The user may approve (carry out the plan from your next step) or keep planning — their feedback comes back in the tool result; revise and present again.",
  "free_search_test": "Test every configured web search engine and report which ones work. Use this to verify engine availability, diagnose search failures, or check whether an API key is configured.",
  "get_goal": "Read the current session goal, including the id and revision that update_goal requires.",
  "glob": "Find files, not directories, whose paths match a glob pattern, including hidden and ignored files. Returns up to 100 paths in modification-time order; a larger result keeps the first paths and reports where the complete list was saved.",
  "grep": "Search file contents with a ripgrep regular expression. Returns matching lines with line numbers, grouped by file. Returns up to 250 matches; a larger result reports where the complete match list was saved.",
  "interrupt_agent": "Ask a subagent to stop its current work. This call returns without waiting for it to stop. You can continue a direct child's conversation later with send_message. Subagents it started will keep running.",
  "job_kill": "Request cancellation of a running background job.",
  "job_list": "List your background jobs (running and finished) with their ids, kinds, and statuses.",
  "job_output": "Read a background job: output since the previous read for stream jobs, or the result of a finished final-output job.",
  "list_agents": "List subagents you started, with their ids, labels, and status. running means it is working; inactive means it is not currently working. You will be notified when a subagent finishes; there is no need to keep checking its status. Use send_message to continue the conversation.",
  "load_workspace_dependencies": "Get absolute paths to bundled Python and library directories, plus bundled Python distribution versions. Node.js and pnpm paths are included when the payload provides them. Python includes numpy, pandas, python-docx, python-pptx, openpyxl, Pillow, lxml, and XlsxWriter. Use these libraries for Office files unless the user or workspace instructions select another environment. When Node.js and pnpm paths are returned, run pnpm with that Node executable and pnpm script path. This does not change PATH or package-manager settings.",
  "mnemon_document_create": "Create one new managed project Document without updating or archiving existing documents. Search first and skip duplicates; save only substantial new reusable project knowledge, with references to related document ids. Capacity exhaustion rejects creation and preserves existing documents.",
  "mnemon_document_manage": "Create or update one managed project Document through the Mnemon Documents control plane. Use for substantial reusable project knowledge, not user-profile preferences, routine progress, raw transcripts, secrets, or small hot-memory facts. Source paths are references inside the workspace and are never edited. Archive is allowed only from a root request and first writes a durable Mnemon cold-reference through an isolated subagent.",
  "mnemon_document_search": "Run one focused search over project-scoped managed Documents before durable Recall. The Host admits only one Documents query per executing Agent turn; parallel calls share that slot, while child turns have independent budgets. Results contain bounded query-local evidence, not complete records. Cold archives are excluded unless a known archive reference requires them.",
  "mnemon_forget": "Forget one insight by exact id only when its provider reports capabilities.forget=true (currently Mnemon Native soft-delete). This is a destructive semantic operation; use only when the user explicitly asks or the insight is verified obsolete or incorrect.",
  "mnemon_link": "Create a typed, bidirectional relation between two known insights in one Memory Space. Use only when its provider reports capabilities.link=true (currently Mnemon Native), the relation improves future recall, and both ids were verified through recall or graph traversal.",
  "mnemon_memory_bodies": "Inspect a bounded Memory Space catalog with ids, routing, capabilities, activation, and health; paths, settings, and statistics are omitted. Use only for explicit space inspection or management, or before a capability-dependent write. Never call it to route Recall: omit memoryBodyIds and mnemon_recall searches every pinned active space.",
  "mnemon_memory_body_create": "Create a new isolated Memory Space under the user-configured persistence strategy. First inspect mnemon_memory_bodies.persistenceStrategy. In manual mode the host fixes the Provider. In automatic mode select only an eligible configured Provider from that policy and supply a concise reason and confidence; the host validates every hard rule and injects saved connection settings. Never invent credentials or endpoints. Use only for a distinct recurring durable scope, then write the qualifying insight with mnemon_remember, which activates it.",
  "mnemon_memory_body_merge": "Non-destructively merge complete Mnemon Native source Memory Spaces into one Mnemon Native target through import, preserving durable nodes and typed graph edges. External providers are not mergeable. Use only after confirming substantial scope overlap or when the user requests consolidation. Source databases are retained and merely deactivated by default.",
  "mnemon_memory_body_update": "Update a Memory Space name, routing description, or activation state. Activation controls reads only. Use conservatively; prefer the user-facing toggle for ordinary manual activation changes.",
  "mnemon_recall": "Recall bounded durable evidence from this turn's pinned MemorySource only when the current question needs history. The Host allows one initial query plus one LLM-chosen different-query refinement, shares one evidence envelope, validates Memory Spaces, ignores brittle semantic filters, and replays duplicate queries. Omit memoryBodyIds to search every pinned active space.",
  "mnemon_related": "Traverse one insight admitted by this turn's mnemon_recall. At most one traversal is allowed per turn; use it only when the owning Memory Space reports capabilities.related=true and graph neighbors materially help. OpenViking does not currently support this operation.",
  "mnemon_remember": "Archive one durable insight in a selected provider-backed Memory Space. Ordinary new hot memory belongs in mnemon_runtime_memory; use direct archival only for explicit long-term persistence or runtime capacity migration. Choose the narrowest existing space, search it first, verify capabilities.remember=true, and wait for the provider receipt. Exact writes require confirmed persistence; providers using semantic extraction may truthfully return skipped. Do not dump transcripts, temporary progress, routine observations, or repository-obvious facts.",
  "mnemon_runtime_memory": "Maintain compact hot memory injected into future turns. Write only new reusable facts supplied or corrected by the user, or information the user explicitly asks to save. Never copy, promote, or summarize evidence returned by Documents, Recall, or Related unless the user explicitly asks to save that exact evidence; answering a read question must stay read-only. add creates one independent fact; replace corrects or consolidates one uniquely matched entry; remove is only for an explicitly withdrawn, obsolete, or wrong entry. target=user is only for who the user is; target=memory is for project/environment/decisions/lessons. Skip questions, guesses, assistant-authored claims, temporary progress, completed-work logs, raw dumps, secrets, rediscoverable facts, and skill-covered guidance. This tool exclusively writes runtime MEMORY.md and USER.md; capacity archival and compaction are automatic. Optional branches (git branch names, target=memory only) project an entry only in sessions on those branches: use them for branch-specific decisions and experiments, tag new branch-scoped entries with the git branch reported in the snapshot header, omit for cross-branch facts; on replace an empty list clears the scope, and an omitted list keeps the current scope.",
  "mnemon_status": "Check a bounded health summary for memory-provider integrations and Memory Spaces. Use only when a memory operation fails or the user asks about memory health; full paths, settings, directories, and per-Space statistics stay in the control plane.",
  "mnemon_subagent_result": "Record a Mnemon delegated result. The child must use its current requestId and result schema from its completion instructions.",
  "mnemon_view_action": "Execute one exact Action offered in the current MNEMON VIEW ROUTES envelope. The Host rechecks write policy and authority at call time and returns a mutation Receipt; an offer is never itself authorization.",
  "mnemon_view_route": "Execute one exact Route offered in the current MNEMON VIEW ROUTES envelope. Use only ids present in that envelope; the Host binds the request to its hidden ReadGrant, enforces call/result/character budgets, and returns Evidence.",
  "multi_search": "Search multiple search engines concurrently and merge/deduplicate ranked results. Cross-source validation with seenIn counts. Use on-demand when high source diversity is needed as it consumes more engine quota.",
  "ops_bash": "Run general commands, builds, git/gh, pipelines and scripts in bash; prefer this command executor over PowerShell. Use file tools for file operations. Each call uses a fresh non-login shell; set workdir explicitly. For scripts longer than about 1 KB or containing heredocs, quotes, backslashes or non-ASCII text, write the script to a file first and pass script_path instead of embedding it in command. Use command for short commands and pipelines. Fix failed bash commands here, do not switch shells or mix PowerShell syntax. Output is bounded with spill paths; verify absolute targets before delete/move. Foreground only: no run_in_background and no job id, so a server or watcher occupies the call until timeoutMs; use host pwsh for background.",
  "ops_glob": "Find paths. Prefer pattern[] batches with ! exclusions; choose paths or details output.",
  "ops_grep": "Search contents with ripgrep; glob[] supports batched filters and ! exclusions. Use summary/count/files_with_matches to reduce output.",
  "ops_inspect_local_file": "Read text ranges (prefer files[] batches, up to 32), known encodings, PDF text or hex. Images: use host read_image.",
  "ops_replace": "Mechanical replacement across files; use host edit for precise changes. Check dry-run results before applying.",
  "platform_search": "Search a specific platform (GitHub / V2EX / Bilibili / Reddit / Hacker News / Stack Overflow / Wikipedia / npm / YouTube / Vimeo) for a query. Returns source URLs with titles and snippets. Use this when the user asks about repos, code, forum threads, videos, discussions, Q&A, encyclopedia entries, or packages.",
  "present": "Declare existing files as final deliverables for the user. Use it when the user needs a separate file, especially Office documents, spreadsheets, and slide decks; prefer your final response when that suffices. The user opens the current files; their contents are not copied.",
  "pwsh": "Execute a PowerShell command (`pwsh -Command`) and return its stdout/stderr. Each call runs in a fresh pwsh process; pass `workdir` instead of using `cd`. Paths use native Windows form (`C:\\...`); read environment variables with `$env:NAME`. Managed `$env:DSH_*` variables expose current harness environment facts. Long output is truncated to its tail; the full output is saved to a file whose path is reported when available. On Windows a force-killed command settles as `[exit code: 1]` without a signal marker — treat it as an interruption, not a command failure. Before any delete or move, verify that the resolved absolute target path is the intended one; never run it against a computed path you have not checked. Do not assign to automatic variables such as `$HOME`; variable names are case-insensitive, so `$home` is the same read-only variable. Commands may run under a file sandbox; a blocked file operation is reported as `[sandbox: file access denied under <mode> mode]`, a policy denial: do not retry another way. Under the Windows sandbox, read-only pwsh runs in PowerShell ConstrainedLanguage mode, while workspace-write stays in FullLanguage unless host policy says otherwise. In read-only, prefer cmdlets and core types (`[string]`, `[datetime]`, `[regex]`, `[guid]`); .NET static calls (`[System.IO.*]::`, `[math]::`), `Add-Type`, COM objects, and reflection fail with \"only core types\" errors. `-f` formatting, property access, and core cmdlets work. In both confined modes, programs cannot open named pipes, so a command that captures another program's output through piped stdio (Node.js `child_process.spawn`/`exec` with the default `stdio: 'pipe'`) fails with EPERM, while `stdio: 'inherit'` and `stdio: 'ignore'` spawns work and PowerShell's own pipelines are unaffected. That EPERM is the documented boundary: do not retry the command another way — escalate the exact command once or restructure it to avoid capturing output.",
  "read": "Read a UTF-8 text file and return line-numbered content.",
  "read_image": "Read a PNG/JPEG/WebP/GIF file and return the image itself. Large images are downscaled automatically; do not install image libraries or create thumbnails to inspect an image.",
  "research": "One-call research: search via smart engine routing, fetch the top pages in full, and return a Markdown brief with dated sources, per-document text and a token estimate. Prefer this over web_search + web_fetch chains when a question needs verified, multi-source answers.",
  "schedule_create": "Create a reminder in the current session that delivers prompt when it becomes due. Supply exactly one timing parameter: after_seconds, at, every_seconds, daily, weekly, or cron. Local times that do not exist in the zone are skipped; repeated local times fire once, at the earlier instant. After downtime, a recurring reminder delivers only its latest missed occurrence. Delivery can repeat after a crash.",
  "schedule_delete": "Delete a reminder in the current session, active or inactive. Deletion does not retract a reminder message that is already queued.",
  "schedule_list": "List the active reminders in the current session.",
  "schedule_update": "Change a reminder in place, keeping its id. Supply a new title, prompt, or at most one timing parameter; omitted fields keep their stored values. To change a relative delay, create a new reminder.",
  "search_context": "Search through compressed block summaries by keyword. Use BEFORE decompressing to find the right block.",
  "send_message": "Send a message to an agent. A working agent receives it at its next step; an idle agent starts a new turn with it. Returns delivery confirmation, not the agent's answer.",
  "skill": "Load the full instructions for a skill. Call it before acting on a task that names or clearly matches a skill in the session skill catalog.",
  "subagent": "Delegate a self-contained task to a subagent (a separate agent that works in its own context) to offload focused, independent work — research, a scoped implementation, an analysis — so it does not consume this conversation's context. The subagent returns its result, not its intermediate steps. It runs in the background by default and returns a subagent id you can continue with `send_message`; you are notified when the run settles.",
  "subagent_fork": "Delegate a task to a subagent that inherits this conversation: a child agent seeded with all completed turns so far (it does not see the current in-flight turn). Use this when the subtask builds on this conversation's context — a follow-up analysis, a review, a continuation — without consuming this conversation's context for the work itself. You receive its result, not its intermediate steps. It runs in the background by default and returns a subagent id you can continue with `send_message`; you are notified when the run settles.",
  "todo_write": "Record and update a task list to plan multi-step work and show progress; skip it for trivial single-step tasks. Add one todo per concrete step before you start. While work remains, keep the todos being worked on `in_progress`, several only when work runs in parallel. Mark each todo `completed` as soon as it is done.",
  "update_goal": "Update the current goal.",
  "video_search": "Search for videos across the web (Bing Videos, DuckDuckGo Videos). Returns video URLs with titles and metadata. Use when the user asks to find videos to watch. For a specific site use platform_search (youtube, vimeo, bilibili).",
  "weather": "Get current weather and daily forecast for a location (via Open-Meteo, no API key required). Use when the user asks about weather, temperature, rain/snow, or forecast for a city or place.",
  "web_fetch": "Fetch the content of a specific HTTP(S) URL and return it decoded to text.",
  "web_search": "Search the web for current information. Returns an optional summary answer and a list of source URLs.",
  "workflow": "Run a JavaScript workflow script that orchestrates subagents at scale. Use this for work that fans out across many independent pieces — an audit over many files, a migration, multi-angle research, adversarial verification of findings — where you write the orchestration as a script instead of delegating turn by turn.\n\nScript-body hooks:\n- `agent(prompt, opts?): Promise<any>` — run one subagent to completion. Without `opts.schema` it resolves to the child's final text; with `opts.schema` (an object-rooted JSON Schema using ONLY type/properties/required/additionalProperties/items/enum/const/oneOf) it resolves to the validated object. Resolves `null` when the child fails (filter with `.filter(Boolean)`). Other opts: `label` (display), `phase` (progress group), and independent `provider`/`model` LLM target overrides.\n- `pipeline(items, ...stages): Promise<any[]>` — run each item through the stages independently with NO barrier between stages (prefer this for multi-stage work). Each stage receives `(prev, item, index)`. A stage throw drops that ITEM to `null` and skips its remaining stages.\n- `parallel(thunks): Promise<any[]>` — run zero-argument functions concurrently and await ALL of them (a barrier; use only when a stage genuinely needs every prior result together). A throwing thunk resolves to `null`.\n- `phase(title)` — start a progress phase; `log(message)` — narrate progress; `args` — the tool call's `args` input, verbatim.\n\nMisused hooks (bad arguments, unknown options, unsupported schemas, tripped caps) end the whole script instead of producing `null`. The script has no filesystem, network, timer, or Node.js APIs; the agents do the work.",
  "write": "Create or fully replace a UTF-8 text file.",
};

const CJK = /[\u4e00-\u9fff]/;

/**
 * 改写 assembly.tools 的描述。
 *
 * 只在「当前描述与快照逐字一致」时替换；否则保留英文并记入 missed。
 * **不就地修改**：命中时用浅拷贝替换 assembly.tools —— assembly.tools 里的对象
 * 很可能就是宿主工具注册表里的同一份引用，就地改写会永久污染它（非中文会话、
 * 其它 lane 都会拿到中文，且原文再不可得）。整条 tools 数组与命中的工具对象
 * 都换成新副本，其余条目按引用复用。
 *
 * @param {object} assembly
 * @returns {{changed: string[], missed: string[]}}
 */
export function rewriteTools(assembly) {
  const changed = [];
  const missed = [];
  if (!assembly || !Array.isArray(assembly.tools)) return { changed, missed };
  const source = assembly.tools;
  const out = source.slice();
  let touched = false;
  for (let i = 0; i < source.length; i++) {
    const t = source[i];
    const name = t?.name;
    if (typeof name !== 'string' || typeof t.description !== 'string') continue;
    const zh = TOOL_ZH[name];
    if (!zh) {
      if (!CJK.test(t.description)) missed.push(name);
      continue;
    }
    if (t.description !== TOOL_EN[name]) {
      missed.push(name); // 原文已变，保留英文
      continue;
    }
    out[i] = { ...t, description: zh };
    touched = true;
    changed.push(name);
  }
  if (touched) assembly.tools = out;
  return { changed, missed };
}
