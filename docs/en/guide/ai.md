# AI assistant

DiagramaHub follows a **BYOL** model (*Bring Your Own LLM*): you connect **your own API key** from an AI provider, and DiagramaHub uses it to generate, improve, fix and explain diagrams. Model usage is billed to **your provider account**, not by DiagramaHub.

## Supported providers

| Provider | Where to get the API key |
|---|---|
| **Google Gemini** | [Google AI Studio](https://aistudio.google.com/app/apikey) |
| **OpenAI GPT** | [OpenAI Platform](https://platform.openai.com/api-keys) |
| **Anthropic Claude** | [Anthropic Console](https://console.anthropic.com/settings/keys) |
| **DeepSeek** | [DeepSeek Platform](https://platform.deepseek.com/api_keys) |
| **Minimax** | [Minimax Platform](https://platform.minimax.io/user-center/basic-information) |

## Configure a provider

1. Go to **Settings → AI Integrations**.
2. Click **Add provider** and choose the provider.
3. Paste your **API Key** and choose the **Model**. The suggested model is marked **Recommended**.
4. Optionally give it a **Custom name** (for example "My Gemini account").
5. Use **Test connection** to check the key before saving it.

If the test fails, the message tells you why: invalid key or missing permissions, an account with no credits, the provider's rate limit, or a model that is not available for that key.

You can connect several providers; each one shows as a card with its model (an image icon if it reads images) and its masked key (for example `AIza...xyz`). Make one the default with the star on its card and temporarily turn off the ones you don't want to use with **Active**. A connection's provider cannot be changed: if you want another one, create a new connection.

??? note "Available models (0.9.x)"
    The list comes from the server's model catalog. It may change between versions.

    | Provider | Models | Recommended | Read images |
    |---|---|---|---|
    | Google Gemini | `gemini-3.8-flash`, `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` | `gemini-3.8-flash` | Yes |
    | OpenAI GPT | `gpt-6-luna`, `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra` | `gpt-6-luna` | Yes |
    | Anthropic Claude | `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-2`, `claude-haiku-5-5` | `claude-sonnet-5-5` | Yes |
    | DeepSeek | `deepseek-flash`, `deepseek-v4-pro` | `deepseek-flash` | No |
    | Minimax | `MiniMax-M2.7`, `MiniMax-M3`, `MiniMax-M2.7-highspeed` | `MiniMax-M2.7` | No |

    If a model you already had configured leaves the list, it is shown as **retired**. It keeps working as long as the provider offers it, and you can change it when editing the connection.

!!! info "Your key is protected"
    - The key is stored **encrypted** in the database.
    - It is never returned in full: the UI only shows a masked version (for example `AIza...xyz`).
    - When editing a connection, leave the field empty to keep the current key.
    - The DiagramaHub server is what calls the provider. Your diagram's code and your messages are sent to the provider you chose, under its own privacy policies.

## The AI chat

In the editor, open **AI Chat**. The chat is the main way to create and modify diagrams with AI: describe what you want in plain language and the assistant replies with the complete diagram.

```mermaid
sequenceDiagram
    participant Y as You
    participant D as DiagramaHub
    participant P as AI provider
    Y->>D: "Add a validation step before payment"
    D->>P: Instructions + current diagram + history
    P-->>D: Reply with the diagram
    D->>D: Checks it renders (and asks for a fix if it fails)
    D-->>Y: Proposed diagram, with its changes
    Y->>D: Apply or Discard
```

### Quick actions

An empty chat shows four suggestions, and they are always available as buttons below the message box:

| Action | What it asks the model |
|---|---|
| **Explain** | To explain the diagram clearly and briefly. It does not change the diagram. |
| **Improve design** | To make it clearer, tidier and easier to read. |
| **Improve process** | To improve the process it represents so it is more efficient. |
| **Fix** | To fix syntax, structure or rendering errors and return the complete diagram. |

### While it replies

The chat shows its progress in three steps: **Thinking**, **Generating** and **Done**, with the elapsed seconds. If the diagram doesn't render and the assistant is fixing it, the step changes to **Fixing (1/2)**. **Stop** ends the reply.

You can type your next message meanwhile and send it when the current reply finishes. If you scroll up, the chat stops jumping to the end and shows **Jump to latest**.

### Review the changes

When the assistant proposes a diagram, the chat shows it as a **Proposed diagram**:

- A summary of how many lines it adds and removes compared to the current diagram, with **View changes** to review only the lines that change.
- The diagram preview, with **View larger**.
- **Apply** puts it in the editor and saves it like any other change. **Undo** shows for a few seconds in case you change your mind.
- **Discard** sets it aside.

Applied and discarded proposals stay as a compact row with their status, and from there you can **Apply again** that version. The assistant knows which ones you applied or discarded, so you can ask it to "undo that" or "try another way".

### Chat sessions

Each diagram has its own chat **sessions**. You can start a **New session**, switch between sessions, rename or delete them, and pick each session's **Model**.

When a conversation gets close to the model's context limit, DiagramaHub **summarizes it automatically** and continues in a new session that starts from that summary. The previous session is marked **Session finished (read-only)**: you can read it, but you can no longer send messages to it.

### Language

The assistant replies in the UI language (Spanish or English), including the labels of the diagrams it generates.

### Prompt history

**History**, in the chat footer, lists the prompts that produced a diagram (not the quick actions), newest first. Search them, click one to put it back in the input, or remove it.

### Diagram from an image

**From image**, in the chat footer, turns a whiteboard photo, a screenshot or a hand-drawn sketch into code of the current diagram's type:

1. Choose, drop or paste (++ctrl+v++ / ++cmd+v++) a PNG, JPEG or WebP image of up to 4 MB.
2. Optionally add instructions ("left to right", "group by team").
3. **Generate**, check the preview and **Apply to diagram** (it replaces the current code).

While it converts, the dialog shows each step (uploading the image, the AI reading it and writing the code, the preview) and the elapsed seconds; it usually takes 5 to 30 seconds, and up to 2 minutes with reasoning models. **Cancel conversion** stops it.

It uses the model selected in the chat, which must read images: the **Gemini, OpenAI and Claude** ones, marked with an image icon in the chat's model picker (and with "reads images" when you set up the provider). With a model that can't read images, such as DeepSeek's and MiniMax's, the button is disabled and says why. The image is sent to that provider with your API key and is not stored by DiagramaHub.

## Automatic fixing

With **Fix generated diagrams automatically** (in **Settings → AI Integrations**, on by default), if the code the AI generates cannot be rendered, DiagramaHub asks the model for a fix before showing it to you. It sends the renderer's error with the lines around it and asks to change only what breaks.

- **PlantUML, D2 and DBML** are checked on the server with the same engine that draws them, with up to **2** fix attempts.
- **Mermaid** is checked in your browser with the same engine that draws the diagram. If it fails, the chat asks for a fix and shows it as a compact notice, **Automatic fix: a syntax error was detected**, with **Details**.

!!! tip "Each automatic fix uses one extra call on your key"
    If you prefer to control usage, turn this option off and use **Fix** only when you need it.

## Fix with AI from the editor

If the diagram has an error, the code panel shows a **Fix with AI** button. The proposal is shown as a line-by-line comparison with the original code, with line numbers and **Show all the code**, so you can review the changes before applying them.

## Replies that are too long

If the diagram the model generates is so large that the reply is cut off at the output limit, DiagramaHub does **not** apply that incomplete code. Instead, the chat tells you the reply was cut off. Ask for a smaller diagram or build it in parts.

## Other AI features

- **AI description**: in the diagram description, **Generate with AI** proposes a text. You can **Refine** it with instructions ("make it shorter", "more technical detail") before you **Accept** it.
- **Convert diagram type**: converts the diagram to another format (for example from PlantUML to Mermaid). The conversion is shown in a preview with warnings about possible incompatibilities and is applied only when you click **Apply conversion**. More in [The editor](editor.md).

## No provider configured

If you try to use an AI feature without an active provider, you will see **AI Configuration Required** with a **Go to Configuration** shortcut.
