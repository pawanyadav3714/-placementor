import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UserAvatar } from "./UserAvatar";
import {
  Home,
  ClipboardList,
  Code,
  FileText,
  Menu,
  Briefcase,
  Sparkles,
  LayoutGrid,
  X,
  GraduationCap,
} from "lucide-react";
import clsx from "clsx";
import { ReactNode, useState, useEffect } from "react";
import { db, collection, onSnapshot, query, where } from "../lib/firebase";

export default function AppLayout({
  children,
  activeTab,
  variant = "dark",
}: {
  children: ReactNode;
  activeTab: string;
  variant?: "dark" | "clay";
}) {
  const isClay = variant === "clay";
  const { profile } = useAuth();
  const [isCollapsed, setIsCollapsed] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 && window.innerWidth < 1024 : false
  );
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [testAlertState, setTestAlertState] = useState<
    "none" | "upcoming" | "live"
  >("none");
  const [releasedTests, setReleasedTests] = useState<any[]>([]);

  const isDemoAdmin = localStorage.getItem("demo_admin_bypass") === "true";
  const role = isDemoAdmin ? "admin" : profile?.role || "student";

  useEffect(() => {
    if (role !== "student") return;
    try {
      const q = query(
        collection(db, "released_tests"),
        where("active", "==", true),
      );
      const unsubscribe = onSnapshot(q, (snapshot) => {
        setReleasedTests(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
        );
      }, (err) => {
        // Suppress permission errors in logs
        setReleasedTests([]);
      });
      return () => unsubscribe();
    } catch (e) {
      setReleasedTests([]);
    }
  }, [role]);

  useEffect(() => {
    if (role !== "student" || releasedTests.length === 0) {
      setTestAlertState("none");
      return;
    }

    const checkTestStatus = () => {
      const now = new Date();
      let hasLive = false;
      let hasUpcoming = false;

      for (const test of releasedTests) {
        if (test.assignDate && test.assignTime) {
          const assignDateTime = new Date(
            `${test.assignDate}T${test.assignTime}`,
          );
          const endTime = new Date(
            assignDateTime.getTime() + (test.duration || 60) * 60000,
          );

          if (now >= assignDateTime && now <= endTime) {
            hasLive = true;
            break;
          } else if (now < assignDateTime) {
            hasUpcoming = true;
          }
        } else {
          // If a test is assigned 'Anytime' and is active, maybe consider it live?
          // The prompt says "upcoming test assigned, and at the time of test running".
          // If no specific time, we can just call it live or upcoming depending on preference.
          // Let's call it upcoming so it shows red, and when they start it they are in the workspace.
          hasUpcoming = true;
        }
      }

      if (hasLive) {
        setTestAlertState("live");
      } else if (hasUpcoming) {
        setTestAlertState("upcoming");
      } else {
        setTestAlertState("none");
      }
    };

    checkTestStatus();
    const interval = setInterval(checkTestStatus, 5000); // Check every 5 seconds
    return () => clearInterval(interval);
  }, [releasedTests, role]);

  const navItems =
    role === "admin"
      ? [
          {
            name: "Admin Dashboard",
            shortName: "Admin",
            path: "/dashboard/admin",
            icon: Home,
            value: "admin-dashboard",
          },
          {
            name: "Question Banks",
            shortName: "Questions",
            path: "/admin/questions",
            icon: ClipboardList,
            value: "admin-questions",
          },
          {
            name: "Companies",
            shortName: "Companies",
            path: "/admin/placement",
            icon: Briefcase,
            value: "admin-placement",
          },
          {
            name: "Test Papers",
            shortName: "Tests",
            path: "/admin/tests",
            icon: FileText,
            value: "admin-tests",
          },
        ]
      : [
          {
            name: "Dashboard",
            shortName: "Dashboard",
            path: "/dashboard/student",
            icon: Home,
            value: "dashboard",
          },
          {
            name: "Companies",
            shortName: "Companies",
            path: "/companies",
            icon: Briefcase,
            value: "companies",
          },
          {
            name: "LeetCode",
            shortName: "Code",
            path: "/code/two-sum",
            icon: Code,
            value: "code",
          },
          {
            name: "Tests",
            shortName: "Tests",
            path: "/tests",
            icon: ClipboardList,
            value: "tests",
            alertState: testAlertState,
          },
          {
            name: "Resume",
            shortName: "Resume",
            path: "/resume",
            icon: FileText,
            value: "resume",
          },
          {
            name: "Interview with AI Models",
            shortName: "AI Interview",
            path: "/interview/session",
            icon: Sparkles,
            value: "interview",
          },
          {
            name: "VS Code",
            shortName: "VS Code",
            path: "/vscode",
            icon: Code,
            value: "vscode",
          },
        ];

  return (
    <div
      className={clsx(
        "min-h-screen flex font-sans",
        isClay ? "clay-canvas text-[#0F172A]" : "bg-[#0A0F1E] text-gray-100"
      )}
    >
      {/* Sidebar Desktop & Tablet */}
      <aside
        className={clsx(
          "hidden md:flex flex-col transition-all duration-300 shrink-0",
          isClay
            ? "m-3 lg:m-4 mr-0 rounded-[28px] clay-sidebar sticky top-4 self-start h-[calc(100vh-2rem)]"
            : "border-r border-white/10 bg-[#111827]/80 backdrop-blur-xl",
          isCollapsed ? "w-[82px]" : "w-64"
        )}
      >
        <div
          className={clsx(
            "flex items-center",
            isClay ? "p-5 pb-4" : "p-6",
            isCollapsed ? "justify-center" : "justify-between gap-2"
          )}
        >
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {isClay && (
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#6366F1] to-[#4338CA] text-white flex items-center justify-center shadow-md shadow-indigo-500/30 shrink-0">
                  <GraduationCap className="w-4.5 h-4.5" />
                </div>
              )}
              <h1
                className={clsx(
                  "text-xl font-extrabold tracking-tight truncate",
                  isClay
                    ? "text-[#3B3CE5]"
                    : "text-2xl font-bold bg-gradient-to-r from-indigo-500 to-cyan-400 bg-clip-text text-transparent"
                )}
              >
                Placements
              </h1>
            </div>
          )}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className={clsx(
              "transition-all cursor-pointer flex items-center justify-center shrink-0",
              isClay
                ? "w-9 h-9 rounded-full clay-icon-btn text-[#1E293B] hover:scale-105 active:scale-95"
                : "text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
            )}
            aria-label="Toggle sidebar"
          >
            <Menu className={isClay ? "w-4.5 h-4.5" : "w-7 h-7"} />
          </button>
        </div>

        <nav className={clsx("flex-1 overflow-y-auto no-scrollbar", isClay ? "px-3.5 space-y-2 pb-4" : "px-4 space-y-2")}>
          {navItems.map((item: any, index: number) => {
            const isActive = activeTab === item.value;
            const isAiHighlight = index === 5 && !isActive;

            return (
              <Link
                key={item.value}
                to={item.path}
                title={isCollapsed ? item.name : undefined}
                className={clsx(
                  "relative flex items-center gap-3 py-3 transition-all duration-200 group",
                  isClay ? "rounded-full" : "rounded-xl",
                  isCollapsed ? "justify-center px-0" : "px-4",
                  isClay
                    ? isActive
                      ? "clay-nav-active text-white font-semibold"
                      : isAiHighlight
                        ? "clay-nav-highlight rounded-2xl text-[#1E1B4B] font-semibold hover:-translate-y-0.5"
                        : "text-[#1E2448] font-medium hover:bg-white/70 hover:shadow-sm rounded-2xl"
                    : isActive
                      ? "bg-indigo-500/20 text-indigo-400 font-medium"
                      : isAiHighlight
                        ? "text-gray-400 hover:text-white hover:bg-white/5 bg-gradient-to-r from-indigo-500/5 to-purple-500/5 border border-indigo-500/10 shadow-[0_0_15px_rgba(99,102,241,0.05)]"
                        : "text-gray-400 hover:text-white hover:bg-white/5"
                )}
              >
                <item.icon
                  className={clsx(
                    "w-5 h-5 flex-shrink-0 transition-transform duration-200 group-hover:scale-110",
                    isClay
                      ? isActive
                        ? "text-white"
                        : index === 5
                          ? "text-[#7C3AED]"
                          : "text-[#334155]"
                      : index === 5 && "text-indigo-400"
                  )}
                />
                {!isCollapsed && (
                  <span className="truncate flex-1 flex items-center justify-between text-sm">
                    <span className="truncate">{item.name}</span>
                    {index === 5 && !isClay && (
                      <span className="text-[10px] font-bold tracking-wider uppercase bg-indigo-500/20 text-indigo-300 px-1.5 py-0.5 rounded-full border border-indigo-500/30">
                        Pro
                      </span>
                    )}
                  </span>
                )}

                {item.alertState && item.alertState !== "none" && (
                  <span
                    className={clsx(
                      "absolute top-3 flex h-3 w-3",
                      isCollapsed ? "right-2" : "right-4"
                    )}
                  >
                    <span
                      className={clsx(
                        "animate-ping absolute inline-flex h-full w-full rounded-full opacity-75",
                        item.alertState === "live" ? "bg-green-400" : "bg-red-400"
                      )}
                    ></span>
                    <span
                      className={clsx(
                        "relative inline-flex rounded-full h-3 w-3",
                        item.alertState === "live" ? "bg-green-500" : "bg-red-500"
                      )}
                    ></span>
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        <div
          className={clsx(
            "flex-1 overflow-y-auto no-scrollbar",
            isClay
              ? "p-3.5 pb-24 sm:p-5 lg:p-6 md:pb-8"
              : "p-4 pb-24 md:p-6 lg:p-8 md:pb-8"
          )}
        >
          {children}
        </div>
      </main>

      {/* Mobile Overflow Bottom Sheet (for Student extra destinations) */}
      {mobileMoreOpen && role !== "admin" && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className={clsx(
              "w-full rounded-t-[28px] p-4 pb-safe shadow-2xl",
              isClay
                ? "clay-panel text-[#0F172A]"
                : "bg-[#111827] border-t border-white/15 text-white"
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={clsx(
                "w-10 h-1.5 rounded-full mx-auto mb-3",
                isClay ? "bg-indigo-200" : "bg-white/20"
              )}
            />
            <div className="flex items-center justify-between px-2 mb-3">
              <span className="text-sm font-bold">More Tools</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className={clsx(
                  "min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full cursor-pointer",
                  isClay
                    ? "clay-icon-btn text-slate-700"
                    : "text-gray-400 hover:text-white hover:bg-white/10"
                )}
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 pb-2">
              {navItems.slice(4).map((item: any) => (
                <Link
                  key={item.value}
                  to={item.path}
                  onClick={() => setMobileMoreOpen(false)}
                  className={clsx(
                    "flex items-center gap-3.5 px-4 min-h-[52px] rounded-2xl transition-all",
                    isClay
                      ? activeTab === item.value
                        ? "clay-nav-active text-white font-semibold"
                        : "clay-chip-neutral text-[#1E2448] font-medium"
                      : activeTab === item.value
                        ? "bg-indigo-500/20 text-indigo-300 font-semibold"
                        : "text-gray-200 hover:bg-white/5"
                  )}
                >
                  <item.icon className="w-5 h-5 shrink-0" />
                  <span className="text-sm">{item.name}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (Clean 4–5 slot thumb-zone navigation) */}
      <nav
        className={clsx(
          "md:hidden fixed bottom-0 inset-x-0 grid items-center h-16 pb-safe px-1 z-40",
          isClay
            ? "clay-mobile-bar"
            : "bg-[#111827]/95 backdrop-blur-lg border-t border-white/10",
          role === "admin" ? "grid-cols-4" : "grid-cols-5"
        )}
      >
        {(role === "admin" ? navItems : navItems.slice(0, 4)).map((item: any) => {
          const isActive = activeTab === item.value;
          return (
            <Link
              key={item.value}
              to={item.path}
              onClick={() => setMobileMoreOpen(false)}
              className={clsx(
                "relative flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 text-center transition-colors",
                isClay
                  ? isActive
                    ? "text-[#6D28D9] font-semibold"
                    : "text-slate-500"
                  : isActive
                    ? "text-indigo-400"
                    : "text-gray-400"
              )}
            >
              <item.icon className="w-5 h-5 shrink-0" />
              <span className="text-[10px] leading-none font-medium whitespace-nowrap truncate max-w-full">
                {item.shortName === "Dashboard" ? "Home" : item.shortName}
              </span>
              {item.alertState && item.alertState !== "none" && (
                <span
                  className={clsx(
                    "absolute top-2 right-1/4 w-2 h-2 rounded-full",
                    item.alertState === "live" ? "bg-green-500" : "bg-red-500"
                  )}
                />
              )}
            </Link>
          );
        })}

        {role !== "admin" && (
          <button
            type="button"
            onClick={() => setMobileMoreOpen((prev) => !prev)}
            className={clsx(
              "flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 text-center cursor-pointer transition-colors",
              isClay
                ? mobileMoreOpen || ["resume", "interview", "vscode"].includes(activeTab)
                  ? "text-[#6D28D9] font-semibold"
                  : "text-slate-500"
                : mobileMoreOpen || ["resume", "interview", "vscode"].includes(activeTab)
                  ? "text-indigo-400"
                  : "text-gray-400"
            )}
            aria-label="More tools"
          >
            <LayoutGrid className="w-5 h-5 shrink-0" />
            <span className="text-[10px] leading-none font-medium whitespace-nowrap">
              More
            </span>
          </button>
        )}
      </nav>
    </div>
  );
}
