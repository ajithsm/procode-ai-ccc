import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  createContext,
  useContext,
} from "react";
import type { ChatSession, Message, AIModel } from "./types";
import { MessageRole, ModelProvider } from "./types";
import { MODELS, APP_NAME, SYSTEM_PROMPT } from "./constants";
import { Sidebar } from "./components/Sidebar";
import { MarkdownRenderer } from "./components/MarkdownRenderer";
import { sendChatMessage } from "./services/geminiService";
import { ModeProvider } from "./ModeContext";
import { parseFile } from "./services/fileParser";
import {
  SendIcon,
  PaperclipIcon,
  UserIcon,
  BotIcon,
  MenuIcon,
  XIcon,
  CloseIcon,
  FileIcon,
  CopyIcon,
  DownloadIcon,
  CheckIcon,
} from "./components/Icons";
import type { CleanCoreReport } from "./types";
import type { CleanCoreViolation } from "@/types/clean-core";

import { sanitizeForLLM } from "./services/utils";

// Theme Management
type Theme = "light" | "dark";
export const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
}>({ theme: "light", toggleTheme: () => {} });

const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const storedTheme = localStorage.getItem("theme") as Theme;
    const preferredTheme = window.matchMedia("(prefers-color-scheme: dark)")
      .matches
      ? "dark"
      : "light";
    const initialTheme = storedTheme || preferredTheme;
    setTheme(initialTheme);
  }, []);

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prevTheme) => (prevTheme === "light" ? "dark" : "light"));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

// Helper Functions
const generateUUID = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0,
      v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });

// App Component
const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ChatLayout />
    </ThemeProvider>
  );
};

const ChatLayout: React.FC = () => {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedModel, setSelectedModel] = useState<AIModel>(MODELS[0]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [activeReport, setActiveReport] = useState<CleanCoreReport | null>(
    null
  );
  const activeChat = chats.find((c) => c.id === activeChatId);

  useEffect(() => {
    if (chats.length === 0) {
      handleNewChat();
    } else if (!activeChatId) {
      setActiveChatId(chats[chats.length - 1].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats]);

  const handleNewChat = () => {
    const newChat: ChatSession = {
      id: generateUUID(),
      title: "New Chat",
      messages: [],
      createdAt: new Date(),
    };
    setChats((prev) => [...prev, newChat]);
    setActiveChatId(newChat.id);
    setUploadedFile(null);
    setActiveReport(null);
  };

  const handleSendMessage = async (content: string) => {
    if (!activeChatId || isLoading) return;

    let fileContent = "";
    if (uploadedFile) {
      setIsLoading(true);
      try {
        fileContent = await parseFile(uploadedFile);
      } catch (error) {
        console.error("File parsing error:", error);
        const errorMsg =
          error instanceof Error
            ? error.message
            : "An unknown error occurred during file parsing.";
        const errorId = generateUUID();
        const errorMsgObj: Message = {
          id: errorId,
          role: MessageRole.ERROR,
          content: `File parsing failed: ${errorMsg}`,
        };
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === activeChatId
              ? { ...chat, messages: [...chat.messages, errorMsgObj] }
              : chat
          )
        );
        setIsLoading(false);
        setUploadedFile(null);
        return;
      }
      setUploadedFile(null); // Clear file after parsing
    }

    const userMessage: Message = {
      id: generateUUID(),
      role: MessageRole.USER,
      content: content,
    };
    const currentChat = chats.find((c) => c.id === activeChatId);
    if (!currentChat) return;

    // Optimistically update UI with user's message
    let updatedTitle = currentChat.title;
    if (currentChat.messages.length === 0 && content.length > 0) {
      updatedTitle =
        content.substring(0, 30) + (content.length > 30 ? "..." : "");
    }
    const updatedMessages = [...currentChat.messages, userMessage];
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === activeChatId
          ? { ...chat, title: updatedTitle, messages: updatedMessages }
          : chat
      )
    );
    setIsLoading(true);

    try {
      //const systemInstruction = fileContent ? `${SYSTEM_PROMPT}\n\nFile Content:\n${fileContent}` : SYSTEM_PROMPT;

      // add this import at top
      const sanitizedFile = sanitizeForLLM(fileContent);
      const systemInstruction = fileContent
        ? `${SYSTEM_PROMPT}\n\nFile Content:\n\`\`\`abap\n${sanitizedFile}\n\`\`\``
        : SYSTEM_PROMPT;

      const { report, response, rawJSON } = await sendChatMessage(
        systemInstruction,
        currentChat.messages, // history
        content, // new message
        selectedModel
      );

      // Store clean core report (if available)
      if (report) {
        setActiveReport(report);
      }

      if (report) {
        // Do NOT add JSON to chat — only show dashboard
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === activeChatId
              ? { ...chat, messages: updatedMessages, report }
              : chat
          )
        );
      } else {
        // normal chat mode
        const botMessage: Message = {
          id: generateUUID(),
          role: MessageRole.MODEL,
          content: response,
        };

        setChats((prev) =>
          prev.map((chat) =>
            chat.id === activeChatId
              ? { ...chat, messages: [...updatedMessages, botMessage] }
              : chat
          )
        );
      }
    } catch (error) {
      console.error(error);
      const errorContent =
        error instanceof Error ? error.message : "An unknown error occurred.";
      const errorMessage: Message = {
        id: generateUUID(),
        role: MessageRole.ERROR,
        content: `Error: ${errorContent}`,
      };
      setChats((prev) =>
        prev.map((chat) =>
          chat.id === activeChatId
            ? { ...chat, messages: [...updatedMessages, errorMessage] }
            : chat
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex h-full w-full text-text-primary dark:text-dark-text-primary">
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        onNewChat={handleNewChat}
        onSwitchChat={(id) => setActiveChatId(id)}
        setChats={setChats}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
      />
      <main className="flex-1 flex flex-col h-full transition-all duration-300">
        <Header
          selectedModel={selectedModel}
          setSelectedModel={setSelectedModel}
          onMenuClick={() => setSidebarOpen(!sidebarOpen)}
        />
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
          <div className="space-y-6">
            {/* Always show conversation */}
            {activeChat && activeChat.messages.length > 0 ? (
              <MessageList
                messages={activeChat.messages}
                isLoading={isLoading}
              />
            ) : (
              <WelcomeScreen />
            )}

            {/* Show Clean Core Dashboard BELOW chat */}
            {activeReport && <CleanCoreDashboard report={activeReport} />}
          </div>
        </div>
        <ChatInput
          onSendMessage={handleSendMessage}
          isLoading={isLoading}
          file={uploadedFile}
          setFile={setUploadedFile}
        />
      </main>
    </div>
  );
};

// ------------------------------------------------------
// CLEAN CORE DASHBOARD UI
// ------------------------------------------------------
const CleanCoreDashboard: React.FC<{ report: CleanCoreReport }> = ({
  report,
}) => {
  return (
    <div className="space-y-6">
      {/* Summary */}
      <section className="bg-foreground dark:bg-dark-foreground p-4 rounded-lg shadow">
        <h2 className="text-xl font-bold mb-2">Summary</h2>
        <p>
          <strong>Language:</strong> {report.summary.language}
        </p>
        <p>
          <strong>Lines of Code:</strong> {report.summary.linesOfCode}
        </p>
        <p>
          <strong>Score:</strong> {report.summary.overallScore}
        </p>
        <p>
          <strong>Risk Level:</strong> {report.summary.riskLevel}
        </p>
        <p>
          <strong>Total Violations:</strong> {report.summary.totalViolations}
        </p>
      </section>

      {/* Severity Breakdown */}
      <section className="bg-foreground dark:bg-dark-foreground p-4 rounded-lg shadow">
        <h2 className="text-xl font-bold mb-2">Severity Breakdown</h2>
        <ul className="list-disc ml-5">
          <li>High: {report.severityBreakdown.high}</li>
          <li>Medium: {report.severityBreakdown.medium}</li>
          <li>Low: {report.severityBreakdown.low}</li>
        </ul>
      </section>

      {/* Violations */}
      <section className="bg-foreground dark:bg-dark-foreground p-4 rounded-lg shadow">
        <h2 className="text-xl font-bold mb-4">Violations</h2>
        {Object.entries(report.violations).map(([category, violations]) => {
          const list = violations as CleanCoreViolation[];

          return (
            <div key={category} className="mb-4">
              <h3 className="text-lg font-semibold capitalize mb-2">
                {category}
              </h3>

              {list.length === 0 ? (
                <p className="text-sm text-text-secondary">
                  No violations found.
                </p>
              ) : (
                list.map((v) => (
                  <div
                    key={v.id}
                    className="border-l-4 border-red-500 pl-3 py-2 my-2"
                  >
                    <p>
                      <strong>{v.id}</strong> — {v.description}
                    </p>
                    <p>
                      <strong>Severity:</strong> {v.severity}
                    </p>
                    <p>
                      <strong>Line:</strong> {v.line || "Unknown"}
                    </p>
                    <pre className="bg-gray-100 dark:bg-gray-700 text-sm p-2 rounded mt-1">
                      {v.snippet}
                    </pre>
                    <p>
                      <strong>Fix:</strong> {v.fixRecommendation}
                    </p>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </section>

      {/* Auto Fixes */}
      <section className="bg-foreground dark:bg-dark-foreground p-4 rounded-lg shadow">
        <h2 className="text-xl font-bold mb-2">Auto Fix Suggestions</h2>
        {report.autoFixes.length === 0 ? (
          <p>No auto-fixes available.</p>
        ) : (
          report.autoFixes.map((fix) => (
            <div
              key={fix.violationId}
              className="border-l-4 border-blue-500 pl-3 py-2 my-2"
            >
              <p>
                <strong>Violation:</strong> {fix.violationId}
              </p>
              <p>
                <strong>Explanation:</strong> {fix.explanation}
              </p>
              <pre className="bg-gray-100 dark:bg-gray-700 p-2 rounded mt-1">
                {fix.fixedSnippet}
              </pre>
            </div>
          ))
        )}
      </section>

      {/* Cleaned Code */}
      {report.cleanedCode && (
        <section className="bg-foreground dark:bg-dark-foreground p-4 rounded-lg shadow">
          <h2 className="text-xl font-bold mb-2">Cleaned Code</h2>
          <pre className="bg-gray-900 text-white p-4 rounded max-h-[400px] overflow-auto">
            {report.cleanedCode}
          </pre>
        </section>
      )}

      {/* Recommendations */}
      <section className="bg-foreground dark:bg-dark-foreground p-4 rounded-lg shadow">
        <h2 className="text-xl font-bold mb-2">Recommendations</h2>
        <ul className="list-disc ml-5">
          {report.recommendations.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </section>
    </div>
  );
};

const Header: React.FC<{
  selectedModel: AIModel;
  setSelectedModel: (model: AIModel) => void;
  onMenuClick: () => void;
}> = ({ selectedModel, setSelectedModel, onMenuClick }) => {
  return (
    <header className="flex items-center justify-between p-4 bg-foreground dark:bg-dark-foreground border-b border-border dark:border-dark-border shadow-sm">
      <div className="flex items-center gap-4">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
        >
          <MenuIcon className="w-6 h-6" />
        </button>
        <div className="flex items-center gap-2">
          <img
            src="/pro-p-logo.jpg"
            alt="ProCode AI Logo"
            className="w-8 h-8 rounded-lg object-cover"
          />
          <h1 className="text-xl font-semibold hidden sm:block">{APP_NAME}</h1>
        </div>
      </div>
      <div className="relative">
        <select
          value={selectedModel.id}
          onChange={(e) => {
            const model = MODELS.find((m) => m.id === e.target.value);
            if (model) setSelectedModel(model);
          }}
          className="bg-background dark:bg-dark-background border border-border dark:border-dark-border rounded-md py-2 pl-3 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:focus:ring-dark-primary"
        >
          {MODELS.map((model) => (
            <option
              key={model.id}
              value={model.id}
              disabled={model.isPlaceholder}
            >
              {model.name} {model.isPlaceholder ? "(not configured)" : ""}
            </option>
          ))}
        </select>
      </div>
    </header>
  );
};

const MessageList: React.FC<{ messages: Message[]; isLoading: boolean }> = ({
  messages,
  isLoading,
}) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const handleCopyResponse = (message: Message) => {
    if (!message.content) return;
    navigator.clipboard.writeText(message.content);
    setCopiedMessageId(message.id);
    setTimeout(() => {
      setCopiedMessageId(null);
    }, 2000);
  };

  const handleDownloadResponse = (message: Message) => {
    if (!message.content) return;
    const text = message.content;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const filename = `ProCode_AI_Response_${message.id.substring(0, 8)}.txt`;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const LoadingMessage: React.FC = () => (
    <div className="flex items-start gap-4">
      <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
        <img
          src="/pro-p-logo.jpg"
          alt="ProCode AI"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="max-w-4xl xl:max-w-5xl 2xl:max-w-6xl w-full">
        <div className="w-full rounded-lg px-4 py-3 shadow-sm bg-foreground dark:bg-dark-foreground">
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              <div
                className="w-2 h-2 bg-primary dark:bg-dark-primary rounded-full animate-bounce"
                style={{ animationDelay: "0ms" }}
              ></div>
              <div
                className="w-2 h-2 bg-primary dark:bg-dark-primary rounded-full animate-bounce"
                style={{ animationDelay: "150ms" }}
              ></div>
              <div
                className="w-2 h-2 bg-primary dark:bg-dark-primary rounded-full animate-bounce"
                style={{ animationDelay: "300ms" }}
              ></div>
            </div>
            <span className="text-sm text-text-secondary dark:text-dark-text-secondary">
              Clean Core Checker is Processing...
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`flex items-start gap-4 ${
            msg.role === MessageRole.USER ? "justify-end" : ""
          }`}
        >
          {msg.role !== MessageRole.USER && (
            <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
              <img
                src="/pro-p-logo.jpg"
                alt="ProCode CC Checker"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="max-w-4xl xl:max-w-5xl 2xl:max-w-6xl w-full group">
            <div
              className={`w-full rounded-lg px-4 py-3 shadow-sm font-barlow ${
                msg.role === MessageRole.USER
                  ? "bg-primary text-white dark:bg-dark-primary dark:text-dark-text-primary"
                  : msg.role === MessageRole.ERROR
                  ? "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300"
                  : "bg-foreground dark:bg-dark-foreground"
              }`}
            >
              {msg.role === MessageRole.USER ? (
                <pre className="whitespace-pre-wrap font-mono text-sm">
                  {msg.content}
                </pre>
              ) : (
                <MarkdownRenderer content={msg.content} />
              )}
            </div>
            {msg.role === MessageRole.MODEL && (
              <div className="flex items-center justify-end gap-1 mt-1.5 px-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => handleCopyResponse(msg)}
                  title="Copy response"
                  className="p-1 rounded-md text-text-secondary hover:bg-accent dark:hover:bg-dark-accent"
                >
                  {copiedMessageId === msg.id ? (
                    <CheckIcon className="w-4 h-4 text-green-500" />
                  ) : (
                    <CopyIcon className="w-4 h-4" />
                  )}
                </button>
                <button
                  onClick={() => handleDownloadResponse(msg)}
                  title="Download response as TXT"
                  className="p-1 rounded-md text-text-secondary hover:bg-accent dark:hover:bg-dark-accent"
                >
                  <DownloadIcon className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
          {msg.role === MessageRole.USER && (
            <div className="w-8 h-8 rounded-full bg-gray-300 dark:bg-gray-600 flex items-center justify-center flex-shrink-0">
              <UserIcon className="w-5 h-5 text-gray-600 dark:text-gray-300" />
            </div>
          )}
        </div>
      ))}
      {isLoading && <LoadingMessage />}
      <div ref={messagesEndRef} />
    </div>
  );
};
const ChatInput: React.FC<{
  onSendMessage: (message: string) => void;
  isLoading: boolean;
  file: File | null;
  setFile: (file: File | null) => void;
}> = ({ onSendMessage, isLoading, file, setFile }) => {
  const [input, setInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    if (input.trim() || file) {
      onSendMessage(input.trim());
      setInput("");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [input]);

  return (
    <div className="px-4 md:px-6 py-4 mt-2 border-t border-gray-300 dark:border-gray-700 bg-foreground dark:bg-dark-foreground">
      {/* File Preview */}
      {file && (
        <div className="mb-3 px-3 py-2 bg-accent dark:bg-dark-accent rounded-md flex justify-between items-center border border-border dark:border-dark-border text-sm">
          <div className="flex items-center gap-2">
            <FileIcon className="w-4 h-4 text-primary dark:text-dark-primary" />
            <span>{file.name}</span>
          </div>
          <button
            onClick={() => setFile(null)}
            className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Chat Input Area */}
      <div className="relative flex items-end bg-background dark:bg-dark-background border border-border dark:border-dark-border rounded-lg p-3 shadow-md">
        {/* File Upload */}
        <button
          onClick={() => fileInputRef.current?.click()}
          className="p-2 mr-2 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700 flex-shrink-0"
        >
          <PaperclipIcon className="w-6 h-6 text-text-secondary" />
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            className="hidden"
            accept=".txt,.pdf,.docx,.xlsx"
          />
        </button>

        {/* MULTILINE TEXTAREA (fully fixed) */}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Paste code or ask anything about SAP Clean Core..."
          className="
            flex-1
            max-h-60
            min-h-[48px]
            p-2
            bg-transparent
            resize-none
            overflow-y-auto
            focus:outline-none
            text-text-primary dark:text-dark-text-primary
            font-barlow
          "
          disabled={isLoading}
        />

        {/* Send Button */}
        <button
          onClick={handleSend}
          disabled={isLoading || (!input.trim() && !file)}
          className="
            ml-2
            p-3 
            bg-primary dark:bg-dark-primary 
            text-white rounded-md
            hover:opacity-90
            disabled:bg-gray-400 dark:disabled:bg-gray-600
          "
        >
          {isLoading ? (
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
          ) : (
            <SendIcon className="w-6 h-6" />
          )}
        </button>
      </div>
    </div>
  );
};

const WelcomeScreen = () => (
  <div className="flex flex-col items-center justify-center h-full text-center">
    <img
      src="/pro-p-logo.jpg"
      alt="ProCode AI Logo"
      className="w-24 h-24 rounded-lg mb-4 object-cover"
    />
    <h1 className="text-4xl font-bold mb-2">Welcome to {APP_NAME}</h1>
    <p className="text-lg text-text-secondary dark:text-dark-text-secondary">
      Your AI-powered partner for Clean Core compliance in SAP development.
    </p>
    <p className="mt-4 max-w-md">
      Paste/Upload your code for analysis or ask questions about Clean Core principles.
    </p>
  </div>
);

export default App;
