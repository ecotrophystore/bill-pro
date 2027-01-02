# What the world is doing: agent-run businesses, and what we take

*Research, 2 January 2027. What the best teams use to run a business with
agents, and where each idea fits in Bill Pro. Pairs with
[agent-org-plan.md](agent-org-plan.md) and
[marketing-team-plan.md](marketing-team-plan.md). No dates.*

---

## A. How to build the agents (engineering)

| Idea | Who / where | What it says | Where it goes in Bill Pro |
|---|---|---|---|
| **Orchestrator–workers** | Anthropic (Research system) | A lead agent hands narrow jobs to helper agents. 90% better on hard tasks, about 15× the tokens. Each helper needs a goal, output format, tools and limits. | The worker → head → manager → Chief shape. Every worker gets a written brief. Layers stay thin. |
| **Start simple** | Anthropic, *Building effective agents* | Use plain code and single calls first; add agents only where a task needs judgment. | Most workers are plain code + one model call. Heads exist only once a team has several workers. |
| **Graders (outcomes)** | Anthropic Managed Agents | A separate grader checks work against a rubric, and the agent tries again. | Head agents are the graders for their team. Each team has a written rubric. |
| **12-Factor Agents** | HumanLayer (Dex Horthy) | Own your prompts, own the context window, own the control flow; small focused agents; tools are just structured outputs; contacting a human is a tool; agents are stateless reducers over saved state. | Our agent loop already owns its loop and prompts. Add: "ask a person" as a tool, every agent's state on the task board (so any run can be paused and resumed), short focused context. |
| **Context engineering** | HumanLayer, Anthropic | What goes in front of the model matters more than model settings. | Each agent reads a short, fresh summary (today's leads, this order), not the whole database. |
| **SOPs as prompts, documents as handoffs** | MetaGPT (research) | Agents with roles follow written procedures and hand each other structured documents, not chat. Fewer errors than chatting agents. | Each handoff is a structured record: *lead brief*, *order brief*, *purchase request*, *issue*. Our existing SOPs (pricing, QC, follow-up) become agent procedures. |
| **MCP + A2A** | Agentic AI Foundation / Linux Foundation | MCP connects agents to tools and data; A2A (v1.0) lets agents from different systems talk. | Bill Pro tools can be exposed over MCP later, so Claude or other assistants can use them with our rules. A2A only if we connect to outside agents (vendors, marketplaces). Not needed to start. |
| **Observability** | OpenTelemetry GenAI conventions, Langfuse (open source) | Trace every agent step: model call, tool run, cost, result. | The agent log records each step with cost. We can send the same traces to Langfuse later if we want dashboards. |
| **Framework choice** | LangGraph, CrewAI, Microsoft Agent Framework, Google ADK, OpenAI Agents SDK, Claude Agent SDK | LangGraph is the usual pick for long-running agents supervised by people; CrewAI for quick role-based prototypes. | We stay on our own small loop in Firebase functions (already built, uses our rules and Approve card). We copy ideas, not frameworks: durable state, resume, human checkpoints. |

## B. How to run the company (operations)

| Idea | Source | What it says | Where it goes |
|---|---|---|---|
| **Jidoka + andon** | Toyota Production System | Machines stop themselves when something is wrong; anyone can pull the cord to stop the line. Check the output yourself, don't trust the machine's own report. | Any agent can **pull the andon**: it stops its own work and raises an issue to its head. Heads check results in Bill Pro's data, never an agent's own "done". You can pause any agent, team or all of them with one switch. |
| **Theory of Constraints (drum–buffer–rope)** | Goldratt; job-shop studies | Plan the whole shop around the bottleneck; protect it with a time buffer; release work only as fast as it can take. In custom shops the bottleneck moves, so pick a control point. | Production day planner schedules around the busiest machine (laser or router) first, keeps a buffer before each delivery date, and warns when orders come in faster than the laser can cut. |
| **Single-threaded owner** | Amazon | One leader, fully owning one outcome, beats team size. | Every agent and every team scorecard has one named human owner. |
| **EOS (Traction)** | Gino Wickman | Weekly scorecard of 5–15 numbers, 3–7 quarterly priorities, an issues list, a fixed weekly meeting. | The Chief agent runs this rhythm; red numbers become issues automatically. |
| **Lean waste / kaizen** | Toyota, Lean Enterprise Institute | Remove waiting, rework and hand-offs; improve a little every week. | Each head reports its team's biggest waste each week (waiting on artwork approval, remakes after QC). |
| **Bounded autonomy** | Klarna, Shopify (reported) | Klarna's full AI customer service hurt satisfaction and rehired people; the fix was agents for routine work, people for edge cases. Shopify asks "could an agent do this?" before adding headcount. | Our trust levels (Look, Tidy, Draft, Act). Agents never talk to customers on their own. We measure quality, not just "how much the agent did". |
| **Laws to keep in mind** | — | **Goodhart:** a number that becomes a target stops measuring well. **Little's law:** more work in progress means longer waits. **Pareto:** 20% of customers bring most of the money. **Conway:** systems copy the shape of the organisation. | Pair every agent target with a quality check (Goodhart). Limit jobs in progress per machine (Little). Win-back and follow-up go to the top customers first (Pareto). Agent teams copy our real teams (Conway). |

## C. How marketing actually grows a brand (marketing science)

| Idea | Source | What it says | Where it goes |
|---|---|---|---|
| **Mental and physical availability** | Ehrenberg-Bass Institute, *How Brands Grow* (Byron Sharp); *How B2B Brands Grow* | Brands grow by being thought of in buying situations and being easy to find and buy, more than by loyalty tricks. | Be everywhere a school or company looks: Google Business Profile, IndiaMART, Instagram, WhatsApp. Consistent look and name on every trophy, box and post. |
| **Category entry points** | Jenni Romaniuk | Buyers think of brands through occasions ("annual day", "sports day", "retirement gift"). Own many occasions, not one. | The Season radar and Content planner are built around occasions. Each post names an occasion. |
| **95:5 rule** | John Dawes, B2B Institute | Only about 5% of business buyers are ready to buy at any time. | Leads and follow-ups for the 5%; steady brand posts and stories for the 95% who'll buy next season. |
| **Brand and activation balance** | Binet & Field (IPA) | Long-term brand building and short-term sales pushes both matter; in B2B the commonly cited split is roughly half and half. | Marketing home shows spend on brand posts vs direct lead campaigns, so the balance is visible. |
| **Local search** | Google; BrightLocal; Whitespark | Google Business Profile and reviews are the top local ranking factors; reviews keep rising in weight. | The Reviews agent asks every delivered customer for a review (salesperson sends). Accurate name, address and phone everywhere. |
| **WhatsApp marketing in India** | Meta; Indian practitioners | Opt-in first; regional language lifts replies; marketing messages are paid per message, replies to customer chats are cheaper. | Tamil + English drafts; only send to people who've opted in; win-back and season reminders go through salespeople. |
| **Conversions back to Meta** | Meta Conversions API for CRM | Send each lead stage (first the raw lead, then each later stage) with the lead ID or WhatsApp click ID. | Marketing plan step 7. |

## D. Repositories worth knowing

We take ideas from these; we don't install them into Bill Pro.

| Repo | What it is | What we take |
|---|---|---|
| [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) | The 12 principles for reliable agents | Section A rules |
| [paperclipai/paperclip](https://github.com/paperclipai/paperclip) | Runs agents as a company: org chart, budget per agent, heartbeat wake-ups, human board | Budgets per agent; agents wake on triggers, not always on; human approval on top |
| [abh2050/agent-org-chart](https://github.com/abh2050/agent-org-chart) | CEO → directors → supervisors → specialists on LangGraph | Confirms the four-level shape; routing trace idea for the agent log |
| [FoundationAgents/MetaGPT](https://github.com/FoundationAgents/MetaGPT) | Software company of role agents following SOPs | SOPs as prompts; structured handoff documents |
| [cbrock84/headcount](https://github.com/cbrock84/headcount) | 16 departments of skills for Claude Code | A library of department procedures to borrow wording from |
| [tmege/agents-company](https://github.com/tmege/agents-company) | 33 Claude Code agent files in a chain of command | Agent brief format |
| [itsPremkumar/ai-company](https://github.com/itsPremkumar/ai-company) | Free self-hostable tool per department | Checklist of departments we might have missed |
| [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) | Role-based crews, hierarchical manager | Manager-delegates-to-workers pattern |
| [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | Durable, resumable agent graphs with human checkpoints | Pause / resume / checkpoint design |
| [langfuse/langfuse](https://github.com/langfuse/langfuse) | Open-source agent tracing and evals | Optional dashboard for agent costs and quality |
| [ContextJet-ai/awesome-llm-observability](https://github.com/ContextJet-ai/awesome-llm-observability) | List of tracing and eval tools | Reference |

*I read descriptions, not every line of code; check activity and licence before using any of them directly.*

## E. Skills already installed on this computer that fit

| Area | Skills |
|---|---|
| Our own | `ecotrophy-master-marketer`, `ecotrophy-los-architect` (lean operating system), `ecotrophy-trophy-architect`, `bill-pro-design` |
| Marketing | `marketing:campaign-plan`, `marketing:performance-report`, `marketing:content-creation`, `marketing:competitive-brief`, `marketing:brand-review`, `marketing:seo-audit`, `google-ads-legends`, `seo-geo-aeo`, `emotional-targeting` |
| Social | `social-media-skills:` seasonal-and-moment-marketing, content-calendar, content-pillars, caption-writer, reels-script, social-proof-and-testimonials, instagram-growth, facebook-strategy, analytics-and-reporting, competitor-analysis, voice-builder; `tamil-viral-reels-creator` |
| Sales | `sales:` lead-triage, route-lead, pipeline-review, daily-briefing, weekly-wrap, win-loss-review, draft-outreach, crm-hygiene-check |
| HR | `human-resources:` onboarding, performance-review, people-report, comp-analysis, org-planning |
| Building agents | `claude-api` (Claude SDK, agents, costs) |

Use: these skills help **me** write the agents' procedures and prompts (for
example, the Season radar's playbook from `seasonal-and-moment-marketing`, the
Post writer's voice from `voice-builder` and your sample posts). They are
not installed into Bill Pro itself.

Marketing connectors (HubSpot, Canva, Ahrefs, Semrush-type) exist in the
marketing plugin but aren't signed in; none is needed for this plan.

## F. What changes in our plans because of this

1. **Andon switch:** every agent can stop itself and raise an issue; you get
   one switch to pause any agent, a team, or all agents.
2. **Check, don't trust:** heads verify results in Bill Pro's data, never an
   agent's own report.
3. **Structured handoffs:** lead brief, order brief, purchase request, issue:
   fixed forms on the task board, not free chat between agents.
4. **"Ask a person" is a tool**, and every agent's state is saved so a
   paused run resumes exactly where it stopped.
5. **Quality beside every target** (Goodhart): e.g. follow-ups sent *and*
   reply rate; posts drafted *and* approved without edits.
6. **Production plans around the bottleneck machine**, with a buffer before
   each delivery date and a limit on jobs in progress.
7. **Marketing built on occasions** (category entry points) and the 95:5
   split: leads for the few ready now, steady brand for everyone else.
8. **One named human owner** for every agent and every scorecard.

## Sources

- Anthropic: [multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) · [building effective agents](https://www.anthropic.com/engineering/building-effective-agents) · [Managed Agents multiagent](https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration) · [outcomes](https://claude.com/changelog/managed-agents-multiagent-outcomes)
- [12-Factor Agents](https://github.com/humanlayer/12-factor-agents) · [Pragmatic Engineer on context engineering](https://newsletter.pragmaticengineer.com/p/context-engineering-with-dex-horthy)
- [MetaGPT paper](https://arxiv.org/abs/2308.00352v4)
- [A2A one year (Linux Foundation)](https://linuxfoundation.org/press/a2a-protocol-surpasses-150-organizations-lands-in-major-cloud-platforms-and-sees-enterprise-production-use-in-first-year) · [A2A v1.0 (Google)](https://opensource.googleblog.com/2026/04/a-year-of-open-collaboration-celebrating-the-anniversary-of-a2a.html) · [Axios on A2A move](https://axios.com/2026/08/17/a2a-agentic-ai-foundation-open-ai-standards)
- Frameworks: [LangChain overview](https://www.langchain.com/resources/ai-agent-frameworks) · [Langfuse comparison](https://langfuse.com/blog/2025-03-19-ai-agent-comparison)
- Observability: [OTel GenAI conventions](https://dev.to/gabrielanhaia/opentelemetry-genai-semantic-conventions-your-llm-traces-should-look-like-this-in-2026-3ff6)
- Toyota: [LEI on TPS and AI agents](https://www.lean.org/the-lean-post/articles/revisiting-the-toyota-production-system-in-the-age-of-ai-coding-agents/) · [Toyota jidoka](https://mag.toyota.co.uk/jidoka-toyota-production-system/) · [andon for agents](https://dev.to/logicalicy/the-factory-must-grow-part-iii-stopping-the-ai-agent-production-line-toyota-style-19if)
- Constraints: [scheduling by constraint (The Fabricator)](https://www.thefabricator.com/thefabricator/article/shopmanagement/scheduling-by-constraint-in-metal-fabrication) · [DBR for make-to-order (MDPI)](https://mdpi.com/2076-3417/12/4/1925)
- Amazon: [two-pizza teams](https://aws.amazon.com/executive-insights/content/amazon-two-pizza-team/) · [single-threaded leader (Inc.)](https://www.inc.com/jeff-haden/when-jeff-bezoss-two-pizza-teams-fell-short-he-turned-to-brilliant-model-amazon-uses-today.html) · [agentic AI at Amazon (GeekWire)](https://www.geekwire.com/2026/how-agentic-ai-is-rewiring-amazons-teams-and-upending-its-traditions/)
- AI-native lessons: [Shopify, Netflix, Klarna](https://www.productledalliance.com/shopify-netflix-and-klarna-teach-us-about-ai-teammates/) · [Shopify memo one year on](https://www.goshdigital.co/blog/tobi-lutke-ai-memo-shopify-one-year-later)
- EOS: [Level 10 meeting](https://www.eosworldwide.com/?p=14876)
- Governance: [AWS agentic AI lens](https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentrel02-bp05.html) · [Drata](https://drata.com/learn/agent-gov/human-in-the-loop-for-ai-agents)
- Marketing science: [95:5 rule](https://business.linkedin.com/advertise/resources/b2b-institute/b2b-research/trends/95-5-rule) · [category entry points in B2B](https://business.linkedin.com/content/dam/lem/business/en/advertise/resources/b2b-institute/b2bi-cepinb2b-final.pdf) · [physical availability](https://www.marketingweek.com/b2b-growth-physical-availability/) · [How B2B Brands Grow](https://marketingscience.info/b2b-reports/)
- Local search: [Google local ranking](https://support.google.com/business/answer/7091?hl=en) · [BrightLocal factors](https://www.brightlocal.com/learn/google-local-algorithm-and-ranking-factors/) · [Whitespark](https://whitespark.ca/local-search-ranking-factors/?via=luc)
- WhatsApp: [Meta CAPI business messaging](https://developers.facebook.com/docs/marketing-api/conversions-api/business-messaging) · [Sprout Social](https://sproutsocial.com/insights/whatsapp-marketing-for-small-business/) · [Zoko India](https://www.zoko.io/post/whatsapp-marketing-strategies-indian-businesses)
- Meta CRM: [Conversions API for CRM](https://developers.facebook.com/docs/marketing-api/conversions-api/conversion-leads-integration)
