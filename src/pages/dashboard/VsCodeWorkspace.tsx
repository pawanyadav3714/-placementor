import { useState, useEffect, useRef } from "react";
import { useAuth } from "../../contexts/AuthContext";
import {
  db,
  handleDatabaseError,
  OperationType,
  collection,
  addDoc,
  query,
  where,
  onSnapshot,
  Timestamp,
  deleteDoc,
  doc,
  updateDoc,
} from "../../lib/firebase";
import { safeStringify } from "../../utils/safeStringify";
import AppLayout from "../../components/AppLayout";
import "../../lib/monacoConfig";
import Editor from "@monaco-editor/react";
import { 
  Search, 
  Plus, 
  Play, 
  Trash2, 
  Mic, 
  MicOff, 
  Check, 
  X, 
  MessageSquare, 
  History, 
  Languages, 
  Settings, 
  PanelLeft, 
  PanelRight, 
  Terminal as TerminalIcon,
  ChevronRight,
  ChevronDown,
  Pin,
  FileCode,
  Maximize2,
  Minimize2,
  Zap,
  Bug,
  Edit2,
  Sparkles,
  Code,
  Volume2,
  VolumeX,
  Folder,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  FilePlus,
  BookOpen,
  SplitSquareVertical,
  Minus
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from "react-resizable-panels";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { useSpeechToText } from "../../hooks/useSpeechToText";
import { SavedQuestion, ProgrammingLanguage, TerminalOutput } from "../../types/vscode";
import { clsx } from "clsx";

export interface WorkspaceFile {
  id: string;
  name: string;
  path: string;
  content: string;
  language: ProgrammingLanguage;
}

const DEFAULT_WORKSPACE_FILES: WorkspaceFile[] = [
  {
    id: "f_rotation",
    name: "12_RotationOfArray.cpp",
    path: "12_RotationOfArray.cpp",
    language: "cpp",
    content: `#include <iostream>
#include <vector>
using namespace std;

// Function to reverse array elements between start and end indices
void reverseArray(int arr[], int start, int end) {
    while (start < end) {
        swap(arr[start], arr[end]);
        start++;
        end--;
    }
}

// Function to rotate array to the right by k positions
void rotateRight(int arr[], int n, int k) {
    k = k % n;
    if (k < 0) k += n;
    
    // Step 1: Reverse entire array
    reverseArray(arr, 0, n - 1);
    // Step 2: Reverse first k elements
    reverseArray(arr, 0, k - 1);
    // Step 3: Reverse remaining n-k elements
    reverseArray(arr, k, n - 1);
}

int main() {
    int n, k;
    cout << "Enter array size n and rotation steps k: ";
    if (!(cin >> n >> k)) {
        // Default demonstration if no interactive input passed
        int arr[] = {1, 2, 3, 4, 5};
        n = 5;
        k = 1;
        cout << "\\n1 2 3 4 5" << endl;
        rotateRight(arr, n, k);
        for (int i = 0; i < n; i++) cout << arr[i] << " ";
        cout << endl;
        return 0;
    }
    
    int* arr = new int[n];
    cout << "Enter " << n << " elements: ";
    for (int i = 0; i < n; i++) {
        cin >> arr[i];
    }
    
    cout << "\\nOriginal Array: ";
    for (int i = 0; i < n; i++) cout << arr[i] << " ";
    cout << endl;
    
    rotateRight(arr, n, k);
    
    cout << "Rotated Array:  ";
    for (int i = 0; i < n; i++) cout << arr[i] << " ";
    cout << endl;
    
    delete[] arr;
    return 0;
}
`
  },
  {
    id: "f_size",
    name: "01_sizeOfArray.cpp",
    path: "01_sizeOfArray.cpp",
    language: "cpp",
    content: `#include <iostream>
using namespace std;

int main() {
    int arr[] = {10, 20, 30, 40, 50};
    int totalBytes = sizeof(arr);
    int elementBytes = sizeof(arr[0]);
    int length = totalBytes / elementBytes;

    cout << "Total Bytes: " << totalBytes << endl;
    cout << "Element Bytes: " << elementBytes << endl;
    cout << "Array Length: " << length << endl;

    return 0;
}
`
  },
  {
    id: "f_pointer",
    name: "02_arrayVsPointer.cpp",
    path: "02_arrayVsPointer.cpp",
    language: "cpp",
    content: `#include <iostream>
using namespace std;

int main() {
    int arr[5] = {1, 2, 3, 4, 5};
    int* ptr = arr;

    cout << "Address of arr[0]: " << arr << endl;
    cout << "Pointer value: " << ptr << endl;
    cout << "Dereference *(ptr + 2): " << *(ptr + 2) << endl;

    return 0;
}
`
  },
  {
    id: "f_search",
    name: "03_linearSearch.cpp",
    path: "03_linearSearch.cpp",
    language: "cpp",
    content: `#include <iostream>
using namespace std;

int linearSearch(int arr[], int n, int target) {
    for (int i = 0; i < n; i++) {
        if (arr[i] == target) return i;
    }
    return -1;
}

int main() {
    int n, target;
    cout << "Enter number of elements: ";
    if (!(cin >> n)) return 0;
    
    int* arr = new int[n];
    cout << "Enter " << n << " elements: ";
    for (int i = 0; i < n; i++) cin >> arr[i];
    
    cout << "Enter target to search: ";
    cin >> target;
    
    int index = linearSearch(arr, n, target);
    if (index != -1) {
        cout << "Element " << target << " found at index " << index << endl;
    } else {
        cout << "Element not found" << endl;
    }
    
    delete[] arr;
    return 0;
}
`
  },
  {
    id: "f_first_cpp",
    name: "first.cpp",
    path: "first.cpp",
    language: "cpp",
    content: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    cout << "Enter student name: ";
    if (cin >> name) {
        cout << "Welcome to VS Code Cloud IDE, " << name << "!" << endl;
    } else {
        cout << "Hello World from VS Code Cloud IDE!" << endl;
    }
    return 0;
}
`
  },
  {
    id: "f_main_py",
    name: "main.py",
    path: "main.py",
    language: "python",
    content: `# Python DSA Interactive Script
name = input("Enter your name: ")
n = int(input("Enter number of elements: "))
print(f"Hello, {name}! Generating squares up to {n}...")
squares = [x * x for x in range(1, n + 1)]
print("Squares:", squares)
`
  },
  {
    id: "f_script_js",
    name: "script.js",
    path: "script.js",
    language: "javascript",
    content: `// JavaScript Algorithm Example
const readline = require('readline');
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

rl.question('Enter numbers separated by space: ', (answer) => {
  const nums = answer.split(' ').map(Number).filter(n => !isNaN(n));
  const sum = nums.reduce((a, b) => a + b, 0);
  console.log('Numbers:', nums);
  console.log('Total Sum:', sum);
  rl.close();
});
`
  }
];

export default function VsCodeWorkspace() {
  const { user } = useAuth();
  
  // Workspace files & active editor tabs
  const [files, setFiles] = useState<WorkspaceFile[]>(DEFAULT_WORKSPACE_FILES);
  const [activeFileId, setActiveFileId] = useState<string>("f_rotation");
  const [openFileIds, setOpenFileIds] = useState<string[]>(["f_rotation", "f_first_cpp", "f_main_py"]);
  
  // Active File Reference
  const activeFile = files.find(f => f.id === activeFileId) || files[0];
  
  // Sidebar mode & visibility
  const [activeSidebarTab, setActiveSidebarTab] = useState<"explorer" | "questions" | "search">("explorer");
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isAiPanelVisible, setIsAiPanelVisible] = useState(false);
  const [isTerminalVisible, setIsTerminalVisible] = useState(true);
  const [isTerminalMaximized, setIsTerminalMaximized] = useState(false);
  const terminalPanelRef = useRef<PanelImperativeHandle>(null);

  const handleToggleTerminalMaximize = () => {
    if (terminalPanelRef.current) {
      if (isTerminalMaximized) {
        terminalPanelRef.current.resize("35%");
        setIsTerminalMaximized(false);
      } else {
        terminalPanelRef.current.resize("80%");
        setIsTerminalMaximized(true);
      }
    }
  };
  
  // Shell Prompt profile: PowerShell (PS) or Bash
  const [shellType, setShellType] = useState<"pwsh" | "bash">("pwsh");
  
  // Folder tree expanded state
  const [isFolderExpanded, setIsFolderExpanded] = useState(true);
  
  // Inline new file creation
  const [isCreatingFile, setIsCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  
  // Saved questions (Firestore)
  const [questions, setQuestions] = useState<SavedQuestion[]>([]);
  const [selectedQuestion, setSelectedQuestion] = useState<SavedQuestion | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  
  // Terminal state
  const [terminalOutputs, setTerminalOutputs] = useState<TerminalOutput[]>([
    {
      type: "system",
      content: "Windows PowerShell\nCopyright (C) Microsoft Corporation. All rights reserved.\n",
      timestamp: Date.now() - 5000
    },
    {
      type: "system",
      content: "PS D:\\Alpha_DSA\\Lec08Array2> g++ .\\12_RotationOfArray.cpp",
      timestamp: Date.now() - 4000
    },
    {
      type: "system",
      content: "PS D:\\Alpha_DSA\\Lec08Array2> .\\a.exe",
      timestamp: Date.now() - 3000
    },
    {
      type: "output",
      content: "1 2 3 4 5\n5 1 2 3 4\n",
      timestamp: Date.now() - 2000
    }
  ]);
  const [interactiveInput, setInteractiveInput] = useState("");
  const [isExecuting, setIsExecuting] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [inputHistory, setInputHistory] = useState<string[]>([
    "g++ .\\12_RotationOfArray.cpp",
    ".\\a.exe"
  ]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [terminalActiveTab, setTerminalActiveTab] = useState<"terminal" | "output" | "problems" | "debug">("terminal");

  // Question Input Modal
  const [isInputVisible, setIsInputVisible] = useState(false);
  const [manualQuestion, setManualQuestion] = useState("");
  const [recognizedText, setRecognizedText] = useState("");
  const [isReviewingSpeech, setIsReviewingSpeech] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // AI Assistant State
  const [aiChat, setAiChat] = useState<{ role: 'user' | 'assistant', content: string }[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceGuidanceEnabled, setVoiceGuidanceEnabled] = useState(false);

  const { isListening, transcript, startListening, stopListening, resetTranscript } = useSpeechToText();

  // Refs
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const interactiveInputRef = useRef<HTMLInputElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const speechRef = useRef<SpeechSynthesisUtterance | null>(null);

  const promptPrefix = shellType === "pwsh" 
    ? "PS D:\\Alpha_DSA\\Lec08Array2> " 
    : "student@vscode:~/Alpha_DSA/Lec08Array2$ ";

  const speakText = (text: string) => {
    if (!voiceGuidanceEnabled) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    speechRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  // Firestore subscription for questions
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, "vscode_questions"),
      where("userId", "==", user.uid)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SavedQuestion));
      docs.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis());
      setQuestions(docs);
    }, (error) => {
      console.warn("VsCodeWorkspace: Firestore questions subscription error:", error?.message || error);
    });
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (transcript) {
      setRecognizedText(transcript);
    }
  }, [transcript]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [terminalOutputs]);

  // Cleanup active session on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
      if (activeSessionId) {
        fetch("/api/terminal/session/kill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: safeStringify({ sessionId: activeSessionId })
        }).catch(() => {});
      }
    };
  }, [activeSessionId]);

  const appendTerminalOutput = (type: TerminalOutput["type"], text: string) => {
    if (!text) return;
    setTerminalOutputs(prev => {
      if (prev.length > 0 && prev[prev.length - 1].type === type && type === "output" && !prev[prev.length - 1].content.endsWith("\n")) {
        const last = prev[prev.length - 1];
        return [
          ...prev.slice(0, -1),
          { ...last, content: last.content + text }
        ];
      }
      return [...prev, { type, content: text, timestamp: Date.now() }];
    });
  };

  // Update file content when edited in Monaco
  const handleEditorChange = (newContent?: string) => {
    if (newContent === undefined) return;
    setFiles(prev => prev.map(f => f.id === activeFileId ? { ...f, content: newContent } : f));
  };

  // Switch to file tab
  const handleOpenFile = (fileId: string) => {
    if (!openFileIds.includes(fileId)) {
      setOpenFileIds(prev => [...prev, fileId]);
    }
    setActiveFileId(fileId);
  };

  // Close file tab
  const handleCloseTab = (fileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const remaining = openFileIds.filter(id => id !== fileId);
    setOpenFileIds(remaining);
    if (activeFileId === fileId && remaining.length > 0) {
      setActiveFileId(remaining[remaining.length - 1]);
    }
  };

  // Create new file
  const handleCreateFile = () => {
    const raw = newFileName.trim();
    if (!raw) {
      setIsCreatingFile(false);
      return;
    }
    const cleanName = raw.replace(/[^\w\.\-]/g, "");
    let detectedLang: ProgrammingLanguage = "cpp";
    if (cleanName.endsWith(".py")) detectedLang = "python";
    else if (cleanName.endsWith(".js")) detectedLang = "javascript";
    else if (cleanName.endsWith(".c")) detectedLang = "c";
    else if (cleanName.endsWith(".java")) detectedLang = "java";
    else if (cleanName.endsWith(".ts")) detectedLang = "typescript";

    const newF: WorkspaceFile = {
      id: "f_" + Date.now(),
      name: cleanName,
      path: cleanName,
      language: detectedLang,
      content: detectedLang === "cpp" 
        ? `#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Hello from ${cleanName}!" << endl;\n    return 0;\n}\n`
        : detectedLang === "c"
        ? `#include <stdio.h>\n\nint main() {\n    printf("Hello from ${cleanName}!\\n");\n    return 0;\n}\n`
        : detectedLang === "python"
        ? `print("Hello from ${cleanName}!")\n`
        : `console.log("Hello from ${cleanName}!");\n`
    };

    setFiles(prev => [...prev, newF]);
    setOpenFileIds(prev => [...prev, newF.id]);
    setActiveFileId(newF.id);
    setNewFileName("");
    setIsCreatingFile(false);
    appendTerminalOutput("system", `[File Explorer] Created new file ${cleanName}`);
  };

  // Delete file
  const handleDeleteFile = (fileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (files.length <= 1) return;
    const target = files.find(f => f.id === fileId);
    if (!target) return;
    if (confirm(`Are you sure you want to delete ${target.name}?`)) {
      setFiles(prev => prev.filter(f => f.id !== fileId));
      setOpenFileIds(prev => prev.filter(id => id !== fileId));
      if (activeFileId === fileId) {
        const remaining = files.filter(f => f.id !== fileId);
        if (remaining.length > 0) setActiveFileId(remaining[0].id);
      }
      appendTerminalOutput("system", `[File Explorer] Deleted file ${target.name}`);
    }
  };

  // Kill running execution
  const stopExecution = async () => {
    if (activeSessionId) {
      try {
        await fetch("/api/terminal/session/kill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: safeStringify({ sessionId: activeSessionId })
        });
      } catch (e) {}
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setActiveSessionId(null);
    setIsExecuting(false);
    appendTerminalOutput("system", "^C\n" + promptPrefix);
  };

  // Execute a command directly in the workspace terminal
  const executeTerminalCommand = async (cmdText: string) => {
    const trimmed = cmdText.trim();
    if (!trimmed) {
      appendTerminalOutput("system", promptPrefix);
      return;
    }

    // Add to input history
    setInputHistory(prev => [...prev, trimmed]);
    setHistoryIndex(-1);

    // Print command execution line with prompt
    appendTerminalOutput("system", `${promptPrefix}${trimmed}`);

    // If client-side clear
    if (trimmed === "clear" || trimmed === "cls") {
      setTerminalOutputs([]);
      return;
    }

    try {
      const response = await fetch("/api/terminal/session/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          command: trimmed,
          workspaceId: user?.uid || "guest_user",
          files: files.map(f => ({ path: f.name, content: f.content }))
        })
      });

      const data = await response.json();

      if (data.status === "clear") {
        setTerminalOutputs([]);
        return;
      }

      if (data.createdFile) {
        // Automatically add newly created file to frontend tree if not existing
        setFiles(prev => {
          if (!prev.some(f => f.name === data.createdFile)) {
            const detectedLang: ProgrammingLanguage = data.createdFile.endsWith(".py") ? "python" : data.createdFile.endsWith(".js") ? "javascript" : "cpp";
            return [...prev, {
              id: "f_" + Date.now(),
              name: data.createdFile,
              path: data.createdFile,
              content: "",
              language: detectedLang
            }];
          }
          return prev;
        });
      }

      if (data.status === "done") {
        if (data.output) {
          appendTerminalOutput("output", data.output);
        }
        return;
      }

      if (data.status === "running") {
        setIsExecuting(true);
        const sessionId = data.sessionId;
        setActiveSessionId(sessionId);

        if (eventSourceRef.current) {
          eventSourceRef.current.close();
        }

        const es = new EventSource(`/api/terminal/session/${sessionId}/stream`);
        eventSourceRef.current = es;

        es.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload.type === "stdout") {
              appendTerminalOutput("output", payload.data);
            } else if (payload.type === "stderr") {
              appendTerminalOutput("error", payload.data);
            } else if (payload.type === "input") {
              // Echo user input
              appendTerminalOutput("input", payload.data);
            } else if (payload.type === "exit") {
              es.close();
              eventSourceRef.current = null;
              setIsExecuting(false);
              setActiveSessionId(null);
              // Return to prompt
              setTimeout(() => {
                appendTerminalOutput("system", promptPrefix);
              }, 100);
            } else if (payload.type === "error") {
              appendTerminalOutput("error", `\n[Process error: ${payload.data}]\n`);
              es.close();
              eventSourceRef.current = null;
              setIsExecuting(false);
              setActiveSessionId(null);
              setTimeout(() => {
                appendTerminalOutput("system", promptPrefix);
              }, 100);
            }
          } catch (e) {
            console.error("SSE parse error:", e);
          }
        };

        es.onerror = () => {
          es.close();
          eventSourceRef.current = null;
          setIsExecuting(false);
          setActiveSessionId(null);
        };
      } else if (data.error) {
        appendTerminalOutput("error", data.error + "\n");
      }
    } catch (err: any) {
      appendTerminalOutput("error", `Terminal Error: ${err.message}\n`);
    }
  };

  // Handle Input submission (both shell commands & interactive STDIN for scanf / cin >>)
  const handleSendInteractiveInput = async () => {
    const rawVal = interactiveInput;
    setInteractiveInput("");

    if (activeSessionId && isExecuting) {
      // Piping dynamic interactive input to running process
      try {
        await fetch("/api/terminal/session/input", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: safeStringify({ sessionId: activeSessionId, input: rawVal })
        });
      } catch (e) {
        appendTerminalOutput("error", "Failed to send input to active process.\n");
      }
    } else {
      // Shell command execution at the prompt
      executeTerminalCommand(rawVal);
    }
  };

  // Green Run Button: Sends the compile & run command to the terminal, exactly like VS Code Code Runner
  const handleRunActiveFile = () => {
    if (isExecuting) {
      stopExecution();
      return;
    }

    setIsTerminalVisible(true);
    setTerminalActiveTab("terminal");

    let runCmd = "";
    if (activeFile.language === "cpp") {
      runCmd = `g++ .\\${activeFile.name} && .\\a.exe`;
    } else if (activeFile.language === "c") {
      runCmd = `gcc .\\${activeFile.name} && .\\a.exe`;
    } else if (activeFile.language === "python") {
      runCmd = `python .\\${activeFile.name}`;
    } else if (activeFile.language === "javascript") {
      runCmd = `node .\\${activeFile.name}`;
    } else if (activeFile.language === "java") {
      const clsName = activeFile.name.replace(".java", "");
      runCmd = `javac ${activeFile.name} && java ${clsName}`;
    } else {
      runCmd = `g++ .\\${activeFile.name} && .\\a.exe`;
    }

    executeTerminalCommand(runCmd);
  };

  const handleSaveQuestion = async (finalText: string) => {
    if (!user || !finalText.trim()) return;
    try {
      const newQuestion = {
        userId: user.uid,
        title: finalText.split("\n")[0].slice(0, 30) + (finalText.length > 30 ? "..." : ""),
        question: finalText,
        language: activeFile.language,
        difficulty: "Unknown",
        createdAt: Timestamp.now(),
        code: activeFile.content
      };
      await addDoc(collection(db, "vscode_questions"), newQuestion);
      setIsInputVisible(false);
      setManualQuestion("");
      setRecognizedText("");
      setIsReviewingSpeech(false);
      resetTranscript();
    } catch (e) {
      handleDatabaseError(e, OperationType.CREATE, "vscode_questions");
    }
  };

  const handleSelectQuestion = (q: SavedQuestion) => {
    setSelectedQuestion(q);
    const existing = files.find(f => f.name.toLowerCase() === q.title.toLowerCase().replace(/\s+/g, "_") + ".cpp");
    if (existing) {
      handleOpenFile(existing.id);
    } else {
      // Create new file for this question
      const fileExt = q.language === "python" ? ".py" : q.language === "javascript" ? ".js" : ".cpp";
      const cleanName = q.title.slice(0, 20).replace(/[^\w]/g, "_") + fileExt;
      const newF: WorkspaceFile = {
        id: "f_" + Date.now(),
        name: cleanName,
        path: cleanName,
        language: q.language,
        content: q.code || q.solution?.code || `// ${q.title}\n// ${q.question}\n`
      };
      setFiles(prev => [...prev, newF]);
      setOpenFileIds(prev => [...prev, newF.id]);
      setActiveFileId(newF.id);
    }
  };

  const handleAiAction = async (action: string) => {
    setIsAiLoading(true);
    addAiMessage('user', `${action.replace(/-/g, ' ')} for ${activeFile.name}`);
    try {
      const response = await fetch("/api/vscode/ai-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({ action, code: activeFile.content, language: activeFile.language })
      });
      const data = await response.json();
      addAiMessage('assistant', data.response);
    } catch (e) {
      addAiMessage('assistant', "Sorry, I couldn't process that request.");
    } finally {
      setIsAiLoading(false);
    }
  };

  const addAiMessage = (role: 'user' | 'assistant', content: string) => {
    setAiChat(prev => [...prev, { role, content }]);
  };

  const filteredQuestions = questions.filter(q => 
    q.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    q.question.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <AppLayout activeTab="vscode">
      <div className="h-[calc(100vh-100px)] flex flex-col bg-[#1e1e1e] border border-white/10 rounded-xl overflow-hidden shadow-2xl select-none">
        
        {/* VS Code Window Header / Navigation Bar */}
        <div className="h-10 bg-[#2d2d2d] border-b border-white/10 flex items-center justify-between px-3">
          {/* Left section: Breadcrumb & Workspace Title */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-300 font-medium">
              <span className="text-blue-400 font-semibold">Alpha_DSA</span>
              <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
              <span className="text-gray-300">Lec08Array2</span>
              <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
              <span className="text-emerald-400 font-mono font-medium">{activeFile.name}</span>
            </div>
          </div>

          {/* Right section: Execution & Layout controls */}
          <div className="flex items-center gap-2">
            {/* Shell Profile Selector */}
            <div className="flex items-center bg-[#1e1e1e] rounded px-2 py-0.5 border border-white/10 text-[11px] text-gray-300">
              <span className="text-gray-500 mr-1.5 font-mono">Shell:</span>
              <select
                value={shellType}
                onChange={(e) => setShellType(e.target.value as "pwsh" | "bash")}
                className="bg-transparent text-blue-400 outline-none cursor-pointer font-mono"
              >
                <option value="pwsh" className="bg-[#2d2d2d] text-white">PowerShell (pwsh)</option>
                <option value="bash" className="bg-[#2d2d2d] text-white">Bash (sh)</option>
              </select>
            </div>

            {/* Language indicator badge */}
            <div className="flex items-center gap-1 bg-[#1e1e1e] rounded px-2 py-0.5 border border-white/10 text-[11px] text-gray-300 uppercase font-mono">
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              <span>{activeFile.language}</span>
            </div>

            {/* Voice Guidance Toggle */}
            <button 
              onClick={() => setVoiceGuidanceEnabled(!voiceGuidanceEnabled)}
              className={clsx(
                "p-1.5 rounded transition-all",
                voiceGuidanceEnabled ? "text-indigo-400 bg-indigo-500/10 border border-indigo-500/30" : "text-gray-400 hover:bg-white/5"
              )}
              title={voiceGuidanceEnabled ? "Voice Guidance Active" : "Enable Voice Guidance"}
            >
              {voiceGuidanceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Run Button (Plays file in interactive terminal) */}
            <button 
              onClick={handleRunActiveFile}
              className={clsx(
                "flex items-center gap-1.5 px-3 py-1 rounded text-xs transition-all font-semibold shadow-sm",
                isExecuting 
                  ? "bg-red-600 hover:bg-red-500 text-white animate-pulse" 
                  : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30"
              )}
              title={isExecuting ? "Stop Running Process (Ctrl+C)" : `Run ${activeFile.name} in Terminal`}
            >
              {isExecuting ? <X className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isExecuting ? "Stop (Ctrl+C)" : "Run Code"}</span>
            </button>

            {/* Toggle Terminal Button */}
            <button 
              onClick={() => setIsTerminalVisible(!isTerminalVisible)}
              className={clsx(
                "p-1.5 rounded transition-colors text-xs flex items-center gap-1",
                isTerminalVisible ? "text-blue-400 bg-blue-500/10" : "text-gray-400 hover:text-white"
              )}
              title="Toggle Terminal Panel"
            >
              <TerminalIcon className="w-4 h-4" />
            </button>

            {/* Toggle AI Panel */}
            <button 
              onClick={() => setIsAiPanelVisible(!isAiPanelVisible)}
              className={clsx(
                "p-1.5 rounded transition-colors text-xs flex items-center gap-1",
                isAiPanelVisible ? "text-indigo-400 bg-indigo-500/10" : "text-gray-400 hover:text-white"
              )}
              title="AI Copilot & Error Analysis"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body: Activity Bar + Resizable Workspace Area */}
        <div className="flex-1 flex overflow-hidden">
          {/* VS Code Far-Left Activity Bar (48px) */}
          <div className="w-12 bg-[#333333] border-r border-white/5 flex flex-col items-center py-2 justify-between z-10 flex-shrink-0">
            <div className="flex flex-col items-center gap-3 w-full">
              {/* Explorer Tab */}
              <button 
                onClick={() => {
                  if (activeSidebarTab === "explorer" && isSidebarVisible) {
                    setIsSidebarVisible(false);
                  } else {
                    setActiveSidebarTab("explorer");
                    setIsSidebarVisible(true);
                  }
                }}
                className={clsx(
                  "w-10 h-10 flex items-center justify-center rounded transition-colors relative",
                  activeSidebarTab === "explorer" && isSidebarVisible ? "text-white" : "text-gray-400 hover:text-white"
                )}
                title="Explorer (Files)"
              >
                {activeSidebarTab === "explorer" && isSidebarVisible && (
                  <div className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-blue-500 rounded-r" />
                )}
                <FileCode className="w-5 h-5" />
              </button>

              {/* Saved Questions Tab */}
              <button 
                onClick={() => {
                  if (activeSidebarTab === "questions" && isSidebarVisible) {
                    setIsSidebarVisible(false);
                  } else {
                    setActiveSidebarTab("questions");
                    setIsSidebarVisible(true);
                  }
                }}
                className={clsx(
                  "w-10 h-10 flex items-center justify-center rounded transition-colors relative",
                  activeSidebarTab === "questions" && isSidebarVisible ? "text-white" : "text-gray-400 hover:text-white"
                )}
                title="DSA Questions Library"
              >
                {activeSidebarTab === "questions" && isSidebarVisible && (
                  <div className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-blue-500 rounded-r" />
                )}
                <BookOpen className="w-5 h-5" />
              </button>

              {/* Search Tab */}
              <button 
                onClick={() => {
                  if (activeSidebarTab === "search" && isSidebarVisible) {
                    setIsSidebarVisible(false);
                  } else {
                    setActiveSidebarTab("search");
                    setIsSidebarVisible(true);
                  }
                }}
                className={clsx(
                  "w-10 h-10 flex items-center justify-center rounded transition-colors relative",
                  activeSidebarTab === "search" && isSidebarVisible ? "text-white" : "text-gray-400 hover:text-white"
                )}
                title="Search Workspace"
              >
                {activeSidebarTab === "search" && isSidebarVisible && (
                  <div className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-blue-500 rounded-r" />
                )}
                <Search className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-3">
              <button 
                onClick={() => setIsInputVisible(true)}
                className="w-10 h-10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                title="Create New Problem"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Resizable Workspaces Panel Group */}
          <PanelGroup orientation="horizontal" className="flex-1 h-full w-full" resizeTargetMinimumSize={{ coarse: 20, fine: 8 }}>
            {/* Left Sidebar Panel (File Explorer or Questions) */}
            {isSidebarVisible && (
              <>
                <Panel defaultSize="22%" minSize="12%" maxSize="45%" className="bg-[#252526] border-r border-white/5 flex flex-col h-full overflow-hidden">
                  {/* Explorer View */}
                  {activeSidebarTab === "explorer" && (
                    <div className="flex flex-col h-full">
                      {/* Explorer Title & Actions */}
                      <div className="h-9 px-3 border-b border-white/5 flex items-center justify-between text-xs font-semibold text-gray-400 uppercase tracking-wider">
                        <span>Explorer</span>
                        <div className="flex items-center gap-1 text-gray-400">
                          <button 
                            onClick={() => setIsCreatingFile(true)}
                            className="p-1 hover:text-white hover:bg-white/5 rounded transition-colors"
                            title="New File"
                          >
                            <FilePlus className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => appendTerminalOutput("system", "[File Explorer] Workspace refreshed.")}
                            className="p-1 hover:text-white hover:bg-white/5 rounded transition-colors"
                            title="Refresh Explorer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => setIsFolderExpanded(!isFolderExpanded)}
                            className="p-1 hover:text-white hover:bg-white/5 rounded transition-colors"
                            title="Collapse/Expand Folder"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Folder Tree */}
                      <div className="flex-1 overflow-y-auto custom-scrollbar p-1">
                        {/* Root Project Folder */}
                        <div 
                          onClick={() => setIsFolderExpanded(!isFolderExpanded)}
                          className="flex items-center gap-1.5 px-2 py-1 text-xs font-bold text-gray-300 hover:bg-[#2a2d2e] cursor-pointer rounded select-none uppercase tracking-wide"
                        >
                          {isFolderExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
                          )}
                          <FolderOpen className="w-4 h-4 text-amber-400" />
                          <span>ALPHA_DSA / LEC08ARRAY2</span>
                        </div>

                        {/* Folder Contents */}
                        {isFolderExpanded && (
                          <div className="pl-4 mt-0.5 space-y-0.5">
                            {/* Inline New File Input */}
                            {isCreatingFile && (
                              <div className="flex items-center gap-2 px-2 py-1 bg-[#37373d] rounded text-xs">
                                <FileCode className="w-3.5 h-3.5 text-blue-400" />
                                <input 
                                  type="text" 
                                  value={newFileName}
                                  onChange={(e) => setNewFileName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleCreateFile();
                                    else if (e.key === "Escape") setIsCreatingFile(false);
                                  }}
                                  onBlur={handleCreateFile}
                                  autoFocus
                                  placeholder="filename.cpp"
                                  className="w-full bg-transparent text-white outline-none font-mono text-xs"
                                />
                              </div>
                            )}

                            {/* Workspace Files */}
                            {files.map(f => {
                              const isActive = f.id === activeFileId;
                              const isCpp = f.language === "cpp" || f.language === "c";
                              const isPy = f.language === "python";
                              const isJs = f.language === "javascript";
                              return (
                                <div
                                  key={f.id}
                                  onClick={() => handleOpenFile(f.id)}
                                  className={clsx(
                                    "flex items-center justify-between px-2 py-1 rounded text-xs cursor-pointer group transition-colors",
                                    isActive ? "bg-[#37373d] text-white font-medium" : "text-gray-400 hover:bg-[#2a2d2e] hover:text-gray-200"
                                  )}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <FileCode className={clsx(
                                      "w-3.5 h-3.5 flex-shrink-0",
                                      isCpp ? "text-blue-400" : isPy ? "text-amber-400" : isJs ? "text-yellow-400" : "text-gray-400"
                                    )} />
                                    <span className="truncate font-mono text-[12px]">{f.name}</span>
                                  </div>

                                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1">
                                    <button
                                      onClick={(e) => handleDeleteFile(f.id, e)}
                                      className="p-1 hover:text-red-400 text-gray-500 rounded"
                                      title="Delete file"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Saved Questions View */}
                  {activeSidebarTab === "questions" && (
                    <div className="flex flex-col h-full">
                      <div className="p-3 border-b border-white/5">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">DSA Problems</h3>
                          <button 
                            onClick={() => setIsInputVisible(true)}
                            className="text-xs text-blue-400 hover:text-blue-300 font-semibold"
                          >
                            + New
                          </button>
                        </div>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-500" />
                          <input 
                            type="text" 
                            placeholder="Filter questions..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-[#3c3c3c] text-xs text-gray-300 pl-8 pr-3 py-1.5 rounded outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex-1 overflow-y-auto py-1 custom-scrollbar">
                        {filteredQuestions.map(q => (
                          <button
                            key={q.id}
                            onClick={() => handleSelectQuestion(q)}
                            className="w-full text-left px-3 py-2 flex items-start gap-2.5 hover:bg-[#2a2d2e] transition-colors border-b border-white/5 group"
                          >
                            <FileCode className="w-4 h-4 text-blue-400 mt-0.5 flex-shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs text-gray-200 font-medium truncate">{q.title}</p>
                              <span className="text-[10px] text-gray-500 uppercase">{q.language}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Search View */}
                  {activeSidebarTab === "search" && (
                    <div className="p-3 flex flex-col h-full">
                      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Search</h3>
                      <input 
                        type="text" 
                        placeholder="Search in files..."
                        className="w-full bg-[#3c3c3c] text-xs text-gray-300 px-3 py-2 rounded outline-none"
                      />
                      <p className="text-[11px] text-gray-500 mt-3">Type above to search through code across all files in Alpha_DSA workspace.</p>
                    </div>
                  )}
                </Panel>
                <PanelResizeHandle className="relative w-1.5 bg-[#252526] hover:bg-blue-500 active:bg-blue-600 transition-colors cursor-col-resize group z-10 flex items-center justify-center select-none">
                  <div className="w-0.5 h-6 rounded-full bg-gray-500/40 group-hover:bg-white transition-colors" />
                </PanelResizeHandle>
              </>
            )}

            {/* Center Area: Monaco Editor + Bottom Interactive Terminal */}
            <Panel defaultSize="78%" minSize="35%" className="flex flex-col bg-[#1e1e1e] h-full overflow-hidden">
              <PanelGroup orientation="vertical" className="h-full w-full" resizeTargetMinimumSize={{ coarse: 20, fine: 8 }}>
                {/* Monaco Editor Panel */}
                <Panel defaultSize="60%" minSize="15%" className="flex flex-col h-full overflow-hidden">
                  {/* Editor Open Tabs Bar */}
                  <div className="h-9 bg-[#252526] flex items-center px-1 overflow-x-auto no-scrollbar border-b border-white/5">
                    {openFileIds.map(fid => {
                      const f = files.find(item => item.id === fid);
                      if (!f) return null;
                      const isActive = fid === activeFileId;
                      return (
                        <div 
                          key={fid}
                          onClick={() => setActiveFileId(fid)}
                          className={clsx(
                            "px-3 h-full flex items-center gap-2 text-xs font-mono cursor-pointer border-r border-white/5 transition-all select-none group relative",
                            isActive 
                              ? "bg-[#1e1e1e] text-white border-t-2 border-t-blue-500 font-medium" 
                              : "text-gray-400 hover:bg-[#2a2d2e] hover:text-gray-200"
                          )}
                        >
                          <FileCode className={clsx(
                            "w-3.5 h-3.5",
                            f.language === "cpp" ? "text-blue-400" : f.language === "python" ? "text-amber-400" : "text-yellow-400"
                          )} />
                          <span>{f.name}</span>
                          <button
                            onClick={(e) => handleCloseTab(fid, e)}
                            className="p-0.5 rounded-full hover:bg-white/10 opacity-60 group-hover:opacity-100 text-gray-400 hover:text-white ml-1"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}

                    <button 
                      onClick={() => setIsCreatingFile(true)}
                      className="px-2 py-1 text-gray-400 hover:text-white hover:bg-white/5 rounded ml-1"
                      title="New File"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Monaco Editor */}
                  <div className="flex-1 relative bg-[#1e1e1e]">
                    <Editor
                      height="100%"
                      language={activeFile.language}
                      theme="vs-dark"
                      value={activeFile.content}
                      onChange={handleEditorChange}
                      options={{
                        minimap: { enabled: true },
                        fontSize: 14,
                        fontFamily: "'Consolas', 'Fira Code', 'Courier New', monospace",
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        tabSize: 4,
                        lineNumbers: "on",
                        cursorBlinking: "smooth",
                        smoothScrolling: true,
                        wordWrap: "on"
                      }}
                    />
                  </div>
                </Panel>

                {/* Resizable Terminal Handle & Panel */}
                {isTerminalVisible && (
                  <>
                    <PanelResizeHandle 
                      onDoubleClick={handleToggleTerminalMaximize}
                      className="relative h-2 bg-[#252526] hover:bg-blue-500 active:bg-blue-600 transition-colors cursor-row-resize flex items-center justify-center group z-20 select-none shadow-sm"
                      title="Drag up or down to adjust terminal height. Double click to maximize/restore."
                    >
                      <div className="w-12 h-1 rounded-full bg-gray-500/50 group-hover:bg-white group-active:bg-white transition-colors" />
                    </PanelResizeHandle>
                    
                    <Panel 
                      panelRef={terminalPanelRef}
                      defaultSize="40%" 
                      minSize="10%" 
                      maxSize="90%" 
                      className="bg-[#141414] flex flex-col border-t border-white/10 h-full overflow-hidden"
                    >
                      {/* VS Code Native Terminal Header Bar */}
                      <div className="h-8 bg-[#1e1e1e] flex items-center justify-between px-3 border-b border-white/10 select-none">
                        <div className="flex items-center gap-4 h-full">
                          <button 
                            onClick={() => setTerminalActiveTab("terminal")}
                            className={clsx(
                              "text-xs font-semibold uppercase tracking-wider h-full flex items-center gap-1.5 px-1 font-sans transition-colors",
                              terminalActiveTab === "terminal" ? "text-white border-b-2 border-blue-500 font-bold" : "text-gray-400 hover:text-gray-200"
                            )}
                          >
                            <TerminalIcon className="w-3.5 h-3.5 text-blue-400" />
                            <span>Terminal</span>
                          </button>

                          {/* Process status indicator */}
                          <div className="flex items-center gap-2 pl-2">
                            <span className={clsx(
                              "w-2 h-2 rounded-full",
                              isExecuting ? "bg-emerald-400 animate-pulse" : "bg-gray-600"
                            )} />
                            <span className="text-[11px] font-mono text-gray-400">
                              {shellType === "pwsh" ? "1: pwsh" : "1: bash"} {isExecuting && "(running)"}
                            </span>
                          </div>
                        </div>

                        {/* Right Terminal Header Controls */}
                        <div className="flex items-center gap-2">
                          {isExecuting && (
                            <button
                              onClick={stopExecution}
                              className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 text-[11px] font-mono flex items-center gap-1 transition-all"
                              title="Kill active process (Ctrl+C)"
                            >
                              <X className="w-3 h-3" />
                              <span>Stop (Ctrl+C)</span>
                            </button>
                          )}
                          <button 
                            onClick={handleToggleTerminalMaximize}
                            className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/5 transition-colors"
                            title={isTerminalMaximized ? "Restore Terminal Panel Size" : "Maximize Terminal Panel"}
                          >
                            {isTerminalMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                          </button>
                          <button 
                            onClick={() => setTerminalOutputs([])}
                            className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/5 transition-colors"
                            title="Clear Terminal (cls)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => setIsTerminalVisible(false)}
                            className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/5 transition-colors"
                            title="Close Terminal"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Authentic Terminal Monospace Stream & Interactive Input */}
                      <div 
                        onClick={() => interactiveInputRef.current?.focus()}
                        className="flex-1 bg-[#141414] flex flex-col font-mono text-xs overflow-hidden cursor-text select-text p-3"
                      >
                        <div className="flex-1 overflow-y-auto custom-scrollbar space-y-1 text-gray-300 font-mono">
                          {terminalOutputs.map((out, idx) => (
                            <div 
                              key={idx} 
                              className={clsx(
                                "break-all whitespace-pre-wrap leading-relaxed font-mono",
                                out.type === "output" ? "text-gray-200" :
                                out.type === "error" ? "text-red-400" :
                                out.type === "system" ? "text-blue-300" :
                                "text-emerald-300"
                              )}
                            >
                              {out.type === "input" ? (
                                <span className="flex items-center gap-1.5">
                                  <span className="text-emerald-400 select-none font-bold">❯</span>
                                  <span>{out.content}</span>
                                </span>
                              ) : (
                                <span>{out.content}</span>
                              )}
                            </div>
                          ))}

                          {/* Dynamic Active Prompt Line */}
                          <div className="flex items-center gap-2 pt-1 font-mono">
                            <span className={clsx(
                              "font-bold select-none text-xs font-mono",
                              isExecuting ? "text-emerald-400" : "text-blue-400"
                            )}>
                              {isExecuting ? "❯" : promptPrefix}
                            </span>
                            <input
                              ref={interactiveInputRef}
                              type="text"
                              value={interactiveInput}
                              onChange={(e) => setInteractiveInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSendInteractiveInput();
                                } else if (e.key === "c" && e.ctrlKey) {
                                  e.preventDefault();
                                  stopExecution();
                                } else if (e.key === "ArrowUp") {
                                  if (inputHistory.length > 0) {
                                    e.preventDefault();
                                    const nextIdx = historyIndex === -1 ? inputHistory.length - 1 : Math.max(0, historyIndex - 1);
                                    setHistoryIndex(nextIdx);
                                    setInteractiveInput(inputHistory[nextIdx]);
                                  }
                                } else if (e.key === "ArrowDown") {
                                  if (historyIndex !== -1) {
                                    e.preventDefault();
                                    const nextIdx = historyIndex + 1;
                                    if (nextIdx >= inputHistory.length) {
                                      setHistoryIndex(-1);
                                      setInteractiveInput("");
                                    } else {
                                      setHistoryIndex(nextIdx);
                                      setInteractiveInput(inputHistory[nextIdx]);
                                    }
                                  }
                                }
                              }}
                              placeholder={
                                isExecuting 
                                  ? "Enter dynamic input for scanf / cin >> / input()..." 
                                  : "Type command: g++ .\\12_RotationOfArray.cpp, .\\a.exe, dir, python main.py..."
                              }
                              className="flex-1 bg-transparent text-emerald-300 placeholder-gray-600 outline-none text-xs font-mono caret-emerald-400"
                              autoFocus
                            />
                          </div>
                          <div ref={terminalEndRef} />
                        </div>
                      </div>
                    </Panel>
                  </>
                )}
              </PanelGroup>
            </Panel>

            {/* Right AI Assistant Panel */}
            {isAiPanelVisible && (
              <>
                <PanelResizeHandle className="relative w-1.5 bg-[#252526] hover:bg-indigo-500 active:bg-indigo-600 transition-colors cursor-col-resize group z-10 flex items-center justify-center select-none">
                  <div className="w-0.5 h-6 rounded-full bg-indigo-400/40 group-hover:bg-white transition-colors" />
                </PanelResizeHandle>
                <Panel defaultSize="25%" minSize="15%" maxSize="45%" className="bg-[#252526] border-l border-white/5 flex flex-col h-full overflow-hidden">
                  <div className="p-3 border-b border-white/5 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-indigo-400" />
                      AI Assistant
                    </h3>
                    <button 
                      onClick={() => setIsAiPanelVisible(false)}
                      className="text-gray-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  
                  <div className="flex-1 flex flex-col overflow-hidden">
                    {/* Action buttons */}
                    <div className="p-3 grid grid-cols-2 gap-2 border-b border-white/5">
                      {[
                        { id: 'explain', label: 'Explain Code', icon: MessageSquare },
                        { id: 'find-bugs', label: 'Find Bugs', icon: Bug },
                        { id: 'optimize', label: 'Optimize', icon: Zap },
                        { id: 'fix-errors', label: 'Fix Errors', icon: Check }
                      ].map(btn => (
                        <button
                          key={btn.id}
                          onClick={() => handleAiAction(btn.id)}
                          className="flex flex-col items-center justify-center p-2 rounded bg-[#3c3c3c] hover:bg-[#4a4a4a] text-gray-300 hover:text-white transition-all gap-1 text-[11px]"
                        >
                          <btn.icon className="w-3.5 h-3.5" />
                          <span>{btn.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* Chat stream */}
                    <div className="flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                      {aiChat.length === 0 && (
                        <div className="h-full flex flex-col items-center justify-center text-center p-4 text-gray-500 space-y-2">
                          <MessageSquare className="w-8 h-8 opacity-40" />
                          <p className="text-xs">Ask questions or request analysis for {activeFile.name}.</p>
                        </div>
                      )}
                      {aiChat.map((msg, idx) => (
                        <div key={idx} className={clsx(
                          "p-2.5 rounded text-xs leading-relaxed",
                          msg.role === 'user' ? "bg-indigo-500/10 text-indigo-200 border border-indigo-500/20" : "bg-[#3c3c3c] text-gray-300"
                        )}>
                          <p className="font-bold mb-1 uppercase text-[9px] opacity-60">{msg.role}</p>
                          <div className="whitespace-pre-wrap">{msg.content}</div>
                        </div>
                      ))}
                      {isAiLoading && (
                        <div className="text-center py-2 text-xs text-indigo-400 animate-pulse">
                          AI analyzing...
                        </div>
                      )}
                    </div>

                    {/* Chat input */}
                    <div className="p-3 border-t border-white/5">
                      <div className="relative">
                        <input
                          type="text"
                          value={aiInput}
                          onChange={(e) => setAiInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && aiInput.trim()) {
                              handleAiAction('chat-' + aiInput);
                              setAiInput("");
                            }
                          }}
                          placeholder="Ask AI Copilot..."
                          className="w-full bg-[#3c3c3c] text-xs text-gray-300 p-2 pr-8 rounded outline-none"
                        />
                        <button 
                          disabled={!aiInput.trim() || isAiLoading}
                          onClick={() => {
                            if (aiInput.trim()) {
                              handleAiAction('chat-' + aiInput);
                              setAiInput("");
                            }
                          }}
                          className="absolute right-2 top-2 text-indigo-400 hover:text-indigo-300 disabled:opacity-30"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </Panel>
              </>
            )}
          </PanelGroup>
        </div>

        {/* VS Code Bottom Status Bar */}
        <div className="h-6 bg-[#007acc] text-white flex items-center justify-between px-3 text-[11px] select-none font-sans">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-300" />
              <span>{isExecuting ? "Process Running..." : "Ready"}</span>
            </div>
            <div className="flex items-center gap-1">
              <Bug className="w-3 h-3" />
              <span>0 Errors</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <span className="font-mono">UTF-8</span>
            <span className="font-mono uppercase">{activeFile.language}</span>
            <div className="flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Copilot Ready</span>
            </div>
          </div>
        </div>
      </div>

      {/* New Question / Problem Modal */}
      <AnimatePresence>
        {isInputVisible && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#1e1e1e] border border-white/10 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden"
            >
              <div className="p-5 border-b border-white/5 flex items-center justify-between">
                <h2 className="text-lg font-bold text-white flex items-center gap-2.5">
                  <Code className="text-blue-400" />
                  New Coding Problem
                </h2>
                <button 
                  onClick={() => setIsInputVisible(false)}
                  className="text-gray-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <textarea 
                  value={manualQuestion}
                  onChange={(e) => setManualQuestion(e.target.value)}
                  placeholder="Type coding problem description... (e.g. Write a C++ function to rotate an array to the right by k steps)"
                  className="w-full h-36 bg-[#2d2d2d] text-gray-200 p-3 rounded-xl outline-none border border-transparent focus:border-blue-500/50 resize-none font-sans text-sm"
                />

                <div className="flex justify-end gap-3">
                  <button 
                    onClick={() => setIsInputVisible(false)}
                    className="px-4 py-2 rounded-lg text-gray-400 hover:text-white text-sm"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={() => handleSaveQuestion(manualQuestion)}
                    disabled={!manualQuestion.trim()}
                    className="px-6 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-lg text-sm transition-all"
                  >
                    Create & Save
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.02);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.2);
        }
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </AppLayout>
  );
}
