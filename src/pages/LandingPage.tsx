import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { UserAvatar } from '../components/UserAvatar';
import {
  ChevronDown,
  PlayCircle,
  ArrowRight,
  TerminalSquare,
  Code2,
  BookOpen,
  FileText,
  Building2,
  Zap,
  Sparkles,
  Menu,
  X,
} from 'lucide-react';
import { db, collection, query, orderBy, limit, onSnapshot, where } from '../lib/firebase';
import { motion } from 'framer-motion';

const BG_VIDEO =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260511_230229_7c9bc431-46cf-489a-948d-e8144d8eb5d4.mp4';

export default function LandingPage() {
  const { user, profile, loading, logout } = useAuth();

  const [quotas, setQuotas] = useState([
    { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', icon: '✦', colorClass: 'text-blue-400 text-sm', quota: 98.4 },
    { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', icon: '✦', colorClass: 'text-blue-400 text-sm', quota: 99.1 },
    { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview', icon: '✦', colorClass: 'text-blue-400 text-sm', quota: 97.2 },
    { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview', icon: '✦', colorClass: 'text-blue-400 text-sm', quota: 98.4 },
    { id: 'gemini-pro-latest', name: 'Gemini Pro Latest', icon: '✦', colorClass: 'text-blue-400 text-sm', quota: 92.5 },
    { id: 'gemini-flash-latest', name: 'Gemini Flash Latest', icon: '✦', colorClass: 'text-blue-400 text-sm', quota: 95.2 },
    { id: 'OpenAI', name: 'OpenAI (GPT-4o)', icon: 'O', colorClass: 'text-green-400 font-bold text-sm', quota: 92.5 },
    { id: 'Groq', name: 'Groq (Llama 3)', icon: 'G', colorClass: 'text-orange-400 font-bold text-sm', quota: 95.2 },
    { id: 'OpenRouter', name: 'OpenRouter (DeepSeek)', icon: 'C', colorClass: 'text-gray-300 font-bold text-sm', quota: 64.8 },
    { id: 'Cloudflare', name: 'Cloudflare AI', icon: '♨', colorClass: 'text-amber-500 font-bold text-sm', quota: 89.9 },
  ]);

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAllModelsMobile, setShowAllModelsMobile] = useState(false);
  const [totalStudents, setTotalStudents] = useState<number>(0);
  const [recentUsers, setRecentUsers] = useState<any[]>([]);
  const [upcomingTests, setUpcomingTests] = useState<any[]>([]);
  const [expiredTests, setExpiredTests] = useState<any[]>([]);
  const [isDemoPlaying, setIsDemoPlaying] = useState(false);

  const dashboardPath = profile?.role === 'admin' ? '/dashboard/admin' : '/dashboard/student';

  useEffect(() => {
    const usersRef = collection(db, 'users');

    const unsubscribeCount = onSnapshot(
      usersRef,
      (snap) => {
        setTotalStudents(snap.size);
      },
      (err) => {
        console.warn('Using fallback count for total students:', err);
        setTotalStudents(20);
      }
    );

    const qUsers = query(usersRef, orderBy('createdAt', 'desc'), limit(50));
    const unsubscribeUsers = onSnapshot(
      qUsers,
      (snap) => {
        const docs = snap.docs.map((doc) => doc.data());
        if (docs.length > 0) {
          setRecentUsers(docs);
        } else {
          setRecentUsers([
            { displayName: 'Alex Rivera', email: 'alex.rivera@example.com' },
            { displayName: 'Siddharth Nair', email: 'siddharth.n@google.com' },
            { displayName: 'Maya Chen', email: 'maya.c@amazon.com' },
            { displayName: 'Jordan Taylor', email: 'jordan.t@meta.com' },
            { displayName: 'Elena Rostova', email: 'elena.r@apple.com' },
            { displayName: 'Chen Wei', email: 'chen.w@netflix.com' },
            { displayName: 'Priya Sharma', email: 'priya.s@microsoft.com' },
            { displayName: 'Lucas Gomes', email: 'lucas.g@uber.com' },
            { displayName: 'Aria Vance', email: 'aria.v@anthropic.com' },
            { displayName: 'Marcus Wright', email: 'marcus.w@openai.com' },
            { displayName: 'Zara Khan', email: 'zara.k@tesla.com' },
            { displayName: 'Kenji Sato', email: 'kenji.s@sony.com' },
            { displayName: 'Sofia Rossi', email: 'sofia.r@ferrari.com' },
            { displayName: 'Liam Wilson', email: 'liam.w@stripe.com' },
            { displayName: 'Emma Brown', email: 'emma.b@airbnb.com' },
            { displayName: 'Noah Davis', email: 'noah.d@spotify.com' },
            { displayName: 'Olivia Martinez', email: 'olivia.m@nike.com' },
            { displayName: 'William Taylor', email: 'will.t@adidas.com' },
            { displayName: 'James Anderson', email: 'james.a@samsung.com' },
            { displayName: 'Sophia White', email: 'sophia.w@nvidia.com' },
          ]);
          setTotalStudents(20);
        }
      },
      (err) => {
        console.warn('Using fallback avatars due to read restrictions:', err);
        setRecentUsers([
          { displayName: 'Alex Rivera', email: 'alex.rivera@example.com' },
          { displayName: 'Siddharth Nair', email: 'siddharth.n@google.com' },
          { displayName: 'Maya Chen', email: 'maya.c@amazon.com' },
          { displayName: 'Jordan Taylor', email: 'jordan.t@meta.com' },
          { displayName: 'Elena Rostova', email: 'elena.r@apple.com' },
          { displayName: 'Chen Wei', email: 'chen.w@netflix.com' },
          { displayName: 'Priya Sharma', email: 'priya.s@microsoft.com' },
          { displayName: 'Lucas Gomes', email: 'lucas.g@uber.com' },
          { displayName: 'Aria Vance', email: 'aria.v@anthropic.com' },
          { displayName: 'Marcus Wright', email: 'marcus.w@openai.com' },
        ]);
        setTotalStudents(20);
      }
    );

    const qTest = query(collection(db, 'released_tests'), where('active', '==', true));
    const unsubscribeTests = onSnapshot(
      qTest,
      (snapshot) => {
        const upcoming: any[] = [];
        const expired: any[] = [];
        const now = new Date();
        snapshot.forEach((doc) => {
          const test: any = { id: doc.id, ...doc.data() };
          if (test.assignDate && test.assignTime) {
            const assignDateTime = new Date(`${test.assignDate}T${test.assignTime}`);
            const endTime = new Date(assignDateTime.getTime() + (test.duration || 60) * 60000);
            if (now > endTime) {
              expired.push(test);
            } else {
              upcoming.push(test);
            }
          } else {
            upcoming.push(test);
          }
        });
        setUpcomingTests(upcoming);
        setExpiredTests(expired);
      },
      (err) => {
        console.warn('Using fallback tests due to read restrictions:', err);
        setUpcomingTests([]);
        setExpiredTests([]);
      }
    );

    return () => {
      unsubscribeCount();
      unsubscribeUsers();
      unsubscribeTests();
    };
  }, []);

  useEffect(() => {
    const fetchQuotas = async () => {
      try {
        const res = await fetch('/api/ai-quotas');
        if (res.ok) {
          const data = await res.json();
          setQuotas((prev) =>
            prev.map((q) => {
              const serverQuota = data.find((sq: any) => sq.id === q.id);
              if (serverQuota) {
                return { ...q, quota: serverQuota.percentage };
              }
              return q;
            })
          );
        }
      } catch (err) {
        console.warn('Failed to fetch AI quotas:', err);
      }
    };
    fetchQuotas();
    const interval = setInterval(fetchQuotas, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      className="min-h-screen bg-black text-white font-sans relative overflow-x-hidden"
    >
      {/* Looping Background Video */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <video
          autoPlay
          muted
          loop
          playsInline
          src={BG_VIDEO}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/45 to-black/80" />
      </div>

      {/* Nav */}
      <header className="relative z-50 w-full px-4 sm:px-8 lg:px-16 xl:px-24 py-3.5 sm:py-4 lg:py-5 flex items-center justify-between gap-3">
        {/* Mobile & Tablet Menu Toggle (Left) */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="lg:hidden liquid-glass text-white min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl cursor-pointer shrink-0 active:scale-95 transition-transform"
          aria-label="Toggle Menu"
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        {/* Center Liquid Glass Nav Pill with Smooth Hover Dropdowns (Desktop) */}
        <nav className="hidden lg:flex relative items-center gap-1 rounded-xl px-2 py-1.5">
          {/* Liquid glass background layer (separated so dropdowns are never clipped) */}
          <div className="absolute inset-0 liquid-glass rounded-xl pointer-events-none" />

          {/* Resources Dropdown */}
          <div className="relative group/nav-item z-10">
            <button
              type="button"
              className="flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span>Resources</span>
              <ChevronDown className="w-3.5 h-3.5 group-hover/nav-item:rotate-180 transition-transform duration-300" />
            </button>

            <div className="absolute top-full -left-2 origin-top-left scale-95 opacity-0 invisible group-hover/nav-item:scale-100 group-hover/nav-item:opacity-100 group-hover/nav-item:visible transition-all duration-300 ease-out z-50 pt-3 w-[280px]">
              <div className="bg-[#121520]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col p-1.5">
                <Link
                  to={user ? '/dashboard/student' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                    <Code2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">DSA Practice</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">Master data structures & algorithms</span>
                  </div>
                </Link>
                <Link
                  to={user ? '/code/two-sum' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-7 h-7 rounded-lg bg-green-500/15 text-green-400 flex items-center justify-center shrink-0">
                    <TerminalSquare className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">LeetCode Problems</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">Top interview questions & patterns</span>
                  </div>
                </Link>
                <Link
                  to={user ? '/resume' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-7 h-7 rounded-lg bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">Resume Analyser</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">Score and improve your CV</span>
                  </div>
                </Link>
                <Link
                  to={user ? '/interview/session' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-7 h-7 rounded-lg bg-pink-500/15 text-pink-400 flex items-center justify-center shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">Interview with AI models</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">Live voice interview with AI experts</span>
                  </div>
                </Link>
                <Link
                  to={user ? '/tests' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-7 h-7 rounded-lg bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                    <Zap className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">Mock Test</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">Simulate real coding assessments</span>
                  </div>
                </Link>
                <Link
                  to={user ? '/companies' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-7 h-7 rounded-lg bg-yellow-500/15 text-yellow-400 flex items-center justify-center shrink-0">
                    <Building2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">Company Wise Placement Prep</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">Targeted guides for top tier tech</span>
                  </div>
                </Link>
              </div>
            </div>
          </div>

          {/* Companies Dropdown */}
          <div className="relative group/nav-item z-10">
            <button
              type="button"
              className="flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span>Companies</span>
              <ChevronDown className="w-3.5 h-3.5 group-hover/nav-item:rotate-180 transition-transform duration-300" />
            </button>

            <div className="absolute top-full -left-2 origin-top-left scale-95 opacity-0 invisible group-hover/nav-item:scale-100 group-hover/nav-item:opacity-100 group-hover/nav-item:visible transition-all duration-300 ease-out z-50 pt-3 w-[230px]">
              <div className="bg-[#121520]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col p-1.5">
                <Link
                  to={user ? '/companies/google' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-white text-[#4285F4] font-bold flex items-center justify-center shrink-0 text-sm">G</div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">Google</span>
                    <span className="text-[11px] text-gray-400 mt-0.5 leading-snug">The best company Ever</span>
                  </div>
                </Link>
                <Link
                  to={user ? '/companies/microsoft' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-blue-500/15 text-blue-400 font-bold flex items-center justify-center shrink-0 text-sm">M</div>
                  <span className="text-[13px] font-semibold text-white">Microsoft</span>
                </Link>
                <Link
                  to={user ? '/companies/paytm' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-blue-400/15 text-blue-300 font-bold flex items-center justify-center shrink-0 text-sm">P</div>
                  <span className="text-[13px] font-semibold text-white">Paytm</span>
                </Link>
                <Link
                  to={user ? '/companies/samsung' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-indigo-500/15 text-indigo-400 font-bold flex items-center justify-center shrink-0 text-sm">S</div>
                  <span className="text-[13px] font-semibold text-white">Samsung</span>
                </Link>
                <Link
                  to={user ? '/companies/amazon' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-orange-500/15 text-orange-400 font-bold flex items-center justify-center shrink-0 text-sm">A</div>
                  <span className="text-[13px] font-semibold text-white">Amazon</span>
                </Link>
                <Link
                  to={user ? '/companies/linkedin' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-blue-600/15 text-blue-500 font-bold flex items-center justify-center shrink-0 text-sm">L</div>
                  <span className="text-[13px] font-semibold text-white">Linkedin</span>
                </Link>
                <Link
                  to={user ? '/companies/myntra' : '/auth/login'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-pink-500/15 text-pink-400 font-bold flex items-center justify-center shrink-0 text-sm">M</div>
                  <span className="text-[13px] font-semibold text-white">Myantra</span>
                </Link>
              </div>
            </div>
          </div>

          {/* AI Tools Dropdown */}
          <div className="relative group/nav-item z-10">
            <button
              type="button"
              className="flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span>AI Tools</span>
              <ChevronDown className="w-3.5 h-3.5 group-hover/nav-item:rotate-180 transition-transform duration-300" />
            </button>

            <div className="absolute top-full -left-2 origin-top-left scale-95 opacity-0 invisible group-hover/nav-item:scale-100 group-hover/nav-item:opacity-100 group-hover/nav-item:visible transition-all duration-300 ease-out z-50 pt-3 w-[250px]">
              <div className="bg-[#121520]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col p-1.5">
                {quotas.map((model) => (
                  <Link
                    key={model.id}
                    to={user ? dashboardPath : '/auth/login'}
                    className="px-3 py-2 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                  >
                    <div className={`w-6 h-6 rounded-md bg-white/5 flex items-center justify-center shrink-0 ${model.colorClass}`}>
                      {model.icon}
                    </div>
                    <span className="text-[13px] font-semibold text-white">{model.name}</span>
                  </Link>
                ))}
                <div className="my-1 border-t border-white/10" />
                <Link
                  to={user ? dashboardPath : '/auth/login'}
                  className="px-3 py-2 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-white/5 flex items-center justify-center shrink-0 text-blue-500 font-bold text-sm">∞</div>
                  <div className="flex flex-col flex-1">
                    <span className="text-[13px] font-semibold text-white">Fallback Engine</span>
                    <span className="text-[10px] text-gray-400 leading-snug">Standby</span>
                  </div>
                </Link>
              </div>
            </div>
          </div>

          {/* Pricing Dropdown */}
          <div className="relative group/nav-item z-10">
            <button
              type="button"
              className="flex items-center gap-1 px-3.5 py-2 rounded-lg text-sm font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span>Pricing</span>
              <ChevronDown className="w-3.5 h-3.5 group-hover/nav-item:rotate-180 transition-transform duration-300" />
            </button>

            <div className="absolute top-full -left-2 origin-top-left scale-95 opacity-0 invisible group-hover/nav-item:scale-100 group-hover/nav-item:opacity-100 group-hover/nav-item:visible transition-all duration-300 ease-out z-50 pt-3 w-[230px]">
              <div className="bg-[#121520]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col p-1.5">
                <Link
                  to={user ? dashboardPath : '/auth/register'}
                  className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                >
                  <div className="w-6 h-6 rounded-md bg-green-500/15 text-green-400 font-bold flex items-center justify-center shrink-0 text-base">✓</div>
                  <span className="text-[13px] font-semibold text-white">Absolutely Free Resources.</span>
                </Link>
              </div>
            </div>
          </div>
        </nav>

        {/* Right Actions: Auth / Dashboard */}
        <div className="flex items-center gap-2 sm:gap-3 relative z-50 shrink-0">
          {!loading && user ? (
            <div className="flex items-center gap-2 sm:gap-3">
              <Link
                to={dashboardPath}
                className="inline-flex items-center gap-1.5 bg-white text-black text-xs sm:text-sm font-semibold px-3.5 sm:px-4 min-h-[40px] sm:min-h-[42px] rounded-full hover:bg-white/90 transition-colors shadow-lg whitespace-nowrap shrink-0"
              >
                Dashboard <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <div className="relative">
                <button
                  onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                  className="flex items-center gap-1.5 sm:gap-2 hover:bg-white/10 p-1 sm:p-1.5 sm:pr-3 rounded-full transition-colors cursor-pointer liquid-glass min-h-[40px]"
                  aria-label="Account menu"
                >
                  <UserAvatar profile={profile} className="w-8 h-8 text-xs sm:text-sm" />
                  <span className="text-sm font-medium hidden sm:block whitespace-nowrap">
                    {profile?.displayName || profile?.firstName || 'User'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-gray-300 hidden sm:block" />
                </button>

                {isProfileMenuOpen && (
                  <div className="absolute top-full right-0 mt-2 w-56 bg-[#121520]/95 backdrop-blur-xl border border-white/15 rounded-xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.75)] flex flex-col p-2 z-50">
                    <Link
                      to={dashboardPath}
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                    >
                      <span className="text-[14px]">Dashboard</span>
                    </Link>
                    <Link
                      to="/code/two-sum"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                    >
                      <span className="text-[14px]">LeetCode</span>
                    </Link>
                    <Link
                      to="/interview/history"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                    >
                      <span className="text-[14px]">Interview History</span>
                    </Link>
                    <Link
                      to="/resume"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                    >
                      <span className="text-[14px]">Resume Analyzer</span>
                    </Link>
                    <Link
                      to="/tests"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="px-3 py-2.5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors flex items-center gap-3"
                    >
                      <span className="text-[14px]">Tests</span>
                    </Link>
                    <div className="h-px bg-white/10 my-1" />
                    <button
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        logout();
                      }}
                      className="px-3 py-2.5 hover:bg-rose-500/15 rounded-lg text-rose-400 hover:text-rose-300 transition-colors flex items-center gap-3 text-left cursor-pointer"
                    >
                      <span className="text-[14px]">Logout</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 sm:gap-3">
              <Link
                to="/auth/login"
                className="liquid-glass text-white text-xs sm:text-sm font-medium px-3.5 sm:px-5 min-h-[40px] sm:min-h-[42px] rounded-full hover:bg-white/10 transition-colors inline-flex items-center justify-center whitespace-nowrap shrink-0"
              >
                Log In
              </Link>
              <Link
                to="/auth/register"
                className="bg-white text-black text-xs sm:text-sm font-semibold px-4 sm:px-5 min-h-[40px] sm:min-h-[42px] rounded-full hover:bg-white/90 transition-colors shadow-lg inline-flex items-center justify-center whitespace-nowrap shrink-0"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* Mobile & Tablet Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="relative z-40 mx-4 mb-4 lg:hidden bg-[#101422]/95 backdrop-blur-2xl border border-white/15 rounded-2xl p-4 flex flex-col gap-3 shadow-2xl">
          <div>
            <p className="px-2 pb-2 text-[11px] font-semibold text-white/45 tracking-wide">
              Practice &amp; Tools
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              <Link
                to={user ? dashboardPath : '/auth/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-white/90 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-3"
              >
                <Code2 className="w-4 h-4 text-blue-400 shrink-0" />
                <span>DSA &amp; Dashboard</span>
              </Link>
              <Link
                to={user ? '/code/two-sum' : '/auth/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-white/90 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-3"
              >
                <TerminalSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>LeetCode Workspace</span>
              </Link>
              <Link
                to={user ? '/interview/session' : '/auth/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-white/90 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-3"
              >
                <Sparkles className="w-4 h-4 text-pink-400 shrink-0" />
                <span>AI Mock Interview</span>
              </Link>
              <Link
                to={user ? '/resume' : '/auth/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-white/90 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-3"
              >
                <FileText className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Resume Analyzer</span>
              </Link>
              <Link
                to={user ? '/tests' : '/auth/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-white/90 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-3"
              >
                <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Mock Tests</span>
              </Link>
              <Link
                to={user ? '/companies' : '/auth/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-white/90 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-3"
              >
                <Building2 className="w-4 h-4 text-yellow-400 shrink-0" />
                <span>All Companies</span>
              </Link>
            </div>
          </div>

          <div className="border-t border-white/10 pt-3">
            <p className="px-2 pb-2 text-[11px] font-semibold text-white/45 tracking-wide">
              Company Prep
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {[
                { name: 'Google', slug: 'google' },
                { name: 'Microsoft', slug: 'microsoft' },
                { name: 'Amazon', slug: 'amazon' },
                { name: 'Samsung', slug: 'samsung' },
                { name: 'Paytm', slug: 'paytm' },
                { name: 'LinkedIn', slug: 'linkedin' },
              ].map((c) => (
                <Link
                  key={c.slug}
                  to={user ? `/companies/${c.slug}` : '/auth/login'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-2.5 py-2 min-h-[40px] rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-white/85 hover:text-white flex items-center justify-center transition-colors"
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Test Announcements Marquee */}
      {upcomingTests.length > 0 && (
        <div className="relative z-30 bg-indigo-600/80 backdrop-blur-md border-y border-indigo-400/40 py-2.5 overflow-hidden shadow-[0_0_15px_rgba(99,102,241,0.3)]">
          <div className="flex whitespace-nowrap animate-[marquee_25s_linear_infinite]">
            {[0, 1, 2].map((repeatIdx) => (
              <span
                key={repeatIdx}
                className="text-white font-medium text-sm flex items-center mx-4 gap-2 mr-10 relative"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                <strong>New Tests Upcoming:</strong>
                {upcomingTests
                  .map(
                    (t) =>
                      `${t.title} (${t.assignDate ? `${t.assignDate} at ${t.assignTime}` : 'Anytime'})`
                  )
                  .join(' • ')}
                <span className="ml-2 text-indigo-200">— Login to your dashboard to complete them!</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Hero Content */}
      <main className="relative z-20 w-full px-4 sm:px-8 md:px-12 lg:px-16 xl:px-24 pt-6 pb-10 sm:pt-10 sm:pb-14 lg:pt-16 lg:pb-20 flex flex-col items-start lg:items-center lg:flex-row lg:min-h-[calc(100vh-140px)] gap-8 lg:gap-12">
        {/* Left hero content text */}
        <div className="relative z-10 w-full max-w-[780px] text-left">
          {/* Compact mobile eyebrow (clean, unboxed) */}
          <div className="flex sm:hidden items-center gap-1.5 text-xs font-medium text-indigo-200/90 mb-3">
            <Zap className="w-3.5 h-3.5 text-yellow-400 fill-yellow-400 shrink-0" />
            <span>Powered by 5 AI Models</span>
          </div>

          {/* Tablet & Desktop AI Models bar */}
          <div className="hidden sm:inline-flex items-center gap-3 px-4 py-2 rounded-full liquid-glass mb-6 md:mb-7">
            <div className="flex items-center gap-1.5 border-r border-white/15 pr-3">
              <Zap className="w-4 h-4 text-yellow-400 fill-yellow-400" />
              <span className="text-[13px] font-medium text-white tracking-wide">
                Powered by 5 AI Models
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded flex items-center justify-center bg-blue-500/20 text-blue-400">✦</div>
              <div className="w-5 h-5 rounded flex items-center justify-center bg-orange-500/20 text-orange-400 font-bold text-[10px]">G</div>
              <div className="w-5 h-5 rounded flex items-center justify-center bg-gray-500/20 text-gray-300 font-bold text-[10px]">C</div>
              <div className="w-5 h-5 rounded flex items-center justify-center bg-amber-500/20 text-amber-500 font-bold text-[10px]">♨</div>
              <div className="w-5 h-5 rounded flex items-center justify-center bg-blue-600/20 text-blue-500 font-bold text-[10px]">∞</div>
            </div>
          </div>

          <h1 className="text-[2.15rem] sm:text-5xl md:text-6xl lg:text-7xl font-semibold tracking-tight mb-6 sm:mb-5 leading-[1.08] text-balance">
            <span className="text-white block drop-shadow-md">Crack Placements</span>
            <span className="bg-gradient-to-r from-blue-300 via-indigo-300 to-purple-300 bg-clip-text text-transparent inline-block mt-1 pb-1">
              with AI Excellence
            </span>
          </h1>

          {/* Copy for tablet & desktop (hidden on mobile) */}
          <p className="hidden sm:block text-sm md:text-base text-white/75 mb-8 md:mb-9 max-w-xl leading-relaxed">
            The all-in-one AI platform for DSA, LeetCode patterns, company-wise preparation, PYQs, live mock interviews, and resume analysis.
          </p>

          {/* Single-row ergonomic CTA bar on mobile, spacious side-by-side on tablet/desktop */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 mb-6 sm:mb-9 w-full sm:w-auto">
            {!loading && user ? (
              <Link
                to={dashboardPath}
                className="group flex-1 sm:flex-initial bg-white text-black hover:bg-white/90 px-5 sm:px-7 min-h-[48px] rounded-full text-sm md:text-base font-semibold transition-colors flex items-center justify-center gap-2 shadow-xl whitespace-nowrap"
              >
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Go to Dashboard</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
              </Link>
            ) : (
              <Link
                to="/auth/register"
                className="group flex-1 sm:flex-initial bg-white text-black hover:bg-white/90 px-5 sm:px-7 min-h-[48px] rounded-full text-sm md:text-base font-semibold transition-colors flex items-center justify-center gap-2 shadow-xl whitespace-nowrap"
              >
                <span className="sm:hidden">Start Preparing</span>
                <span className="hidden sm:inline">Start Preparing Now</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
              </Link>
            )}

            <button
              onClick={() => {
                window.speechSynthesis.cancel();
                if (isDemoPlaying) {
                  setIsDemoPlaying(false);
                  return;
                }
                setIsDemoPlaying(true);
                const textToSpeak =
                  'PrepLevel is an AI-powered placement preparation platform that helps students master DSA, coding interviews, aptitude, resume building, and company-specific preparation through personalized learning, mock interviews, and intelligent performance analytics.';
                const utterance = new SpeechSynthesisUtterance(textToSpeak);
                utterance.onend = () => setIsDemoPlaying(false);
                utterance.onerror = () => setIsDemoPlaying(false);
                const voices = window.speechSynthesis.getVoices();
                const femaleVoice = voices.find((v) => {
                  const name = v.name.toLowerCase();
                  const lang = v.lang.toLowerCase();
                  return (
                    (name.includes('female') ||
                      name.includes('samantha') ||
                      name.includes('victoria') ||
                      name.includes('zira') ||
                      name.includes('hazel') ||
                      name.includes('karen') ||
                      name.includes('veena') ||
                      name.includes('moira') ||
                      name.includes('tessa') ||
                      name.includes('susan') ||
                      name.includes('heather') ||
                      name.includes('melina') ||
                      name.includes('laura')) &&
                    lang.startsWith('en')
                  );
                });
                if (femaleVoice) utterance.voice = femaleVoice;
                utterance.pitch = 1.15;
                utterance.rate = 0.95;
                window.speechSynthesis.speak(utterance);
              }}
              className="group shrink-0 liquid-glass hover:bg-white/10 text-white px-4 sm:px-7 min-h-[48px] rounded-full text-sm md:text-base font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              aria-label={isDemoPlaying ? 'Stop Intro' : 'Listen to Intro'}
            >
              <PlayCircle className="w-4 h-4 sm:w-5 sm:h-5 text-white/85 group-hover:text-white transition-colors shrink-0" />
              <span className="sm:hidden">{isDemoPlaying ? 'Stop' : 'Intro'}</span>
              <span className="hidden sm:inline">{isDemoPlaying ? 'Stop Intro' : 'Listen to Intro'}</span>
            </button>
          </div>

          {/* Student community / Welcome Back card */}
          <div className="flex items-center gap-3 sm:gap-4">
            {!loading && user ? (
              <Link
                to={dashboardPath}
                className="flex items-center gap-3 sm:gap-4 liquid-glass p-3 sm:p-3.5 pr-5 sm:pr-6 rounded-2xl hover:bg-white/10 transition-colors w-full sm:w-auto"
              >
                <UserAvatar profile={profile} className="w-10 h-10 sm:w-12 sm:h-12 text-base sm:text-lg border-indigo-400/50 shrink-0" />
                <div className="text-xs sm:text-[13px] text-white/75 flex flex-col justify-center gap-0.5 min-w-0">
                  <span className="text-white font-semibold text-sm sm:text-base tracking-tight truncate">
                    Welcome Back, {profile?.displayName || profile?.firstName || 'Student'}
                  </span>
                  <span className="text-indigo-300">Continue Your Preparation →</span>
                </div>
              </Link>
            ) : (
              <>
                <div className="flex -space-x-2 sm:-space-x-2.5 shrink-0">
                  {recentUsers.slice(0, 12).map((recentUser, idx) => (
                    <div
                      key={idx}
                      className={`relative group/avatar transition-all duration-300 z-10 hover:z-50 ${
                        idx >= 4 ? 'hidden sm:block' : ''
                      }`}
                    >
                      <UserAvatar
                        profile={recentUser}
                        className="w-7 h-7 sm:w-8 sm:h-8 border-2 border-black/80 text-[10px] hover:scale-125 hover:-translate-y-1 transition-all duration-300 relative shadow-lg"
                      />
                      <div className="hidden sm:block absolute top-full mt-3 left-1/2 -translate-x-1/2 bg-[#121520]/95 border border-white/15 rounded-xl p-3 opacity-0 group-hover/avatar:opacity-100 pointer-events-none transition-all duration-300 -translate-y-2 group-hover/avatar:translate-y-0 text-xs whitespace-nowrap z-[100] shadow-2xl backdrop-blur-md min-w-[150px]">
                        <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/10">
                          <div className="w-6 h-6 rounded-full bg-indigo-500/20 flex items-center justify-center text-[10px] font-bold text-indigo-400">
                            {recentUser?.displayName?.charAt(0) || 'S'}
                          </div>
                          <div className="font-bold text-white text-sm truncate">
                            {recentUser?.displayName ||
                              `${recentUser?.firstName || ''} ${recentUser?.lastName || ''}`.trim() ||
                              'Student'}
                          </div>
                        </div>
                        <div className="text-gray-400 flex items-center gap-1.5 overflow-hidden">
                          <Sparkles className="w-3 h-3 text-indigo-400 shrink-0" />
                          <span className="truncate">{recentUser?.email || 'Active Student'}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="text-xs sm:text-[13px] text-white/75 leading-snug">
                  <span className="text-white font-semibold tabular-nums">
                    {totalStudents > 0 ? totalStudents.toLocaleString() : 0}
                  </span>{' '}
                  {totalStudents === 1 ? 'Student' : 'Students'}
                  <span className="hidden sm:inline"><br /></span>
                  <span className="sm:hidden"> · </span>
                  Preparing with AI
                </div>
              </>
            )}
          </div>

          {/* Mobile & Tablet Quick-Launch Feature Grid (replaces desktop hover dropdowns) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mt-7 lg:hidden">
            <Link
              to={user ? '/code/two-sum' : '/auth/login'}
              className="liquid-glass rounded-xl p-3.5 flex items-center gap-2.5 active:scale-[0.98] transition-transform min-h-[56px]"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                <Code2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">DSA &amp; Code</div>
                <div className="text-[11px] text-white/55 truncate">Practice</div>
              </div>
            </Link>

            <Link
              to={user ? '/companies' : '/auth/login'}
              className="liquid-glass rounded-xl p-3.5 flex items-center gap-2.5 active:scale-[0.98] transition-transform min-h-[56px]"
            >
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">Companies</div>
                <div className="text-[11px] text-white/55 truncate">Top PYQs</div>
              </div>
            </Link>

            <Link
              to={user ? '/interview/session' : '/auth/login'}
              className="liquid-glass rounded-xl p-3.5 flex items-center gap-2.5 active:scale-[0.98] transition-transform min-h-[56px]"
            >
              <div className="w-8 h-8 rounded-lg bg-pink-500/15 text-pink-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">AI Interview</div>
                <div className="text-[11px] text-white/55 truncate">Live Voice</div>
              </div>
            </Link>

            <Link
              to={user ? '/resume' : '/auth/login'}
              className="liquid-glass rounded-xl p-3.5 flex items-center gap-2.5 active:scale-[0.98] transition-transform min-h-[56px]"
            >
              <div className="w-8 h-8 rounded-lg bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">Resume</div>
                <div className="text-[11px] text-white/55 truncate">ATS Score</div>
              </div>
            </Link>
          </div>
        </div>

        {/* Right side floating liquid-glass box (AI Models Status — collapsible on mobile, 2-col on tablet, full on desktop) */}
        <div className="relative z-10 w-full lg:max-w-[330px] lg:ml-auto liquid-glass rounded-2xl p-4 sm:p-5 lg:p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h3 className="text-white font-semibold text-sm">AI Models Status</h3>
            <span className="text-[11px] text-emerald-400 font-medium lg:hidden">
              {quotas.length} Online
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-2 sm:gap-2.5 lg:gap-3">
            {quotas.map((model, idx) => (
              <div
                key={model.id}
                className={`items-center justify-between group hover:bg-white/10 p-1.5 -mx-1.5 rounded-lg transition-colors ${
                  !showAllModelsMobile && idx >= 3 ? 'hidden md:flex' : 'flex'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`${model.colorClass} shrink-0`}>{model.icon}</div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[13px] sm:text-sm text-white/85 group-hover:text-white transition-colors truncate">
                      {model.name}
                    </span>
                    <span className="hidden sm:inline text-[10px] text-white/50 font-mono tabular-nums">
                      Quota: {model.quota.toFixed(2)}%
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {model.quota < 10 ? (
                    <>
                      <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)] blink-red" />
                      <span className="text-[11px] text-red-400 font-medium">Low</span>
                    </>
                  ) : (
                    <>
                      <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)] blink-green" />
                      <span className="text-[11px] text-green-400 font-medium">Online</span>
                    </>
                  )}
                </div>
              </div>
            ))}

            <div
              className={`items-center justify-between group hover:bg-white/10 p-1.5 -mx-1.5 rounded-lg transition-colors pt-2.5 border-t border-white/10 mt-1 md:col-span-2 lg:col-span-1 ${
                !showAllModelsMobile ? 'hidden md:flex' : 'flex'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="text-blue-400 font-bold text-sm">∞</div>
                <div className="flex flex-col">
                  <span className="text-[13px] sm:text-sm text-white/85 group-hover:text-white transition-colors">
                    Fallback Engine
                  </span>
                  <span className="hidden sm:inline text-[10px] text-white/50">Standby</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] blink-green" />
                <span className="text-[11px] text-emerald-400 font-medium">Active</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAllModelsMobile((prev) => !prev)}
            className="md:hidden mt-3 w-full min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-white/80 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>{showAllModelsMobile ? 'Show fewer models' : `Show all ${quotas.length} models`}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                showAllModelsMobile ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </main>

      {/* Stats Strip (Clean 2x2 on mobile, 3x2 on tablet, single row on desktop) */}
      <div className="relative z-20 w-full px-4 sm:px-8 md:px-12 lg:px-16 xl:px-24 pb-8 sm:pb-12">
        <div className="liquid-glass rounded-2xl p-4 sm:p-6 lg:p-8 grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-nowrap lg:justify-between gap-3 sm:gap-5 lg:gap-4 shadow-xl">
          <div className="flex items-center gap-3 sm:gap-4 group hover:bg-white/5 p-2 rounded-xl transition-colors">
            <div className="bg-amber-500/15 text-amber-400 p-2.5 sm:p-3 rounded-xl shrink-0">
              <Code2 className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-xl font-bold text-white tabular-nums">10,000+</div>
              <div className="text-[11px] sm:text-xs text-white/60 truncate">DSA Questions</div>
            </div>
          </div>

          <div className="hidden lg:block w-px h-12 bg-white/10 self-center" />

          <div className="flex items-center gap-3 sm:gap-4 group hover:bg-white/5 p-2 rounded-xl transition-colors">
            <div className="bg-emerald-500/15 text-emerald-400 p-2.5 sm:p-3 rounded-xl shrink-0">
              <TerminalSquare className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-xl font-bold text-white tabular-nums">8,000+</div>
              <div className="text-[11px] sm:text-xs text-white/60 truncate">LeetCode</div>
            </div>
          </div>

          <div className="hidden lg:block w-px h-12 bg-white/10 self-center" />

          <div className="flex items-center gap-3 sm:gap-4 group hover:bg-white/5 p-2 rounded-xl transition-colors">
            <div className="bg-yellow-500/15 text-yellow-400 p-2.5 sm:p-3 rounded-xl shrink-0">
              <BookOpen className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-xl font-bold text-white tabular-nums">500+</div>
              <div className="text-[11px] sm:text-xs text-white/60 truncate">Company PYQs</div>
            </div>
          </div>

          <div className="hidden lg:block w-px h-12 bg-white/10 self-center" />

          <div className="hidden sm:flex items-center gap-3 sm:gap-4 group hover:bg-white/5 p-2 rounded-xl transition-colors">
            <div className="bg-purple-500/15 text-purple-400 p-2.5 sm:p-3 rounded-xl shrink-0">
              <FileText className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-xl font-bold text-white tabular-nums">50,000+</div>
              <div className="text-[11px] sm:text-xs text-white/60 truncate">Interview Qs</div>
            </div>
          </div>

          <div className="hidden lg:block w-px h-12 bg-white/10 self-center" />

          <div className="flex items-center gap-3 sm:gap-4 group hover:bg-white/5 p-2 rounded-xl transition-colors">
            <div className="bg-pink-500/15 text-pink-400 p-2.5 sm:p-3 rounded-xl shrink-0">
              <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-xl font-bold text-white tabular-nums">100+</div>
              <div className="text-[11px] sm:text-xs text-white/60 truncate">Companies</div>
            </div>
          </div>

          <div className="hidden lg:block w-px h-12 bg-white/10 self-center" />

          <div className="hidden sm:flex items-center gap-3 sm:gap-4 group hover:bg-white/5 p-2 rounded-xl transition-colors">
            <div className="bg-blue-500/15 text-blue-400 p-2.5 sm:p-3 rounded-xl shrink-0">
              <div className="text-base sm:text-lg font-bold text-center leading-none">AI</div>
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-xl font-bold text-white">AI-Powered</div>
              <div className="text-[11px] sm:text-xs text-white/60 truncate">Solutions &amp; Guides</div>
            </div>
          </div>
        </div>
      </div>

      {/* Trusted By Section (Balanced 3x3 grid on mobile, airy wrap on tablet & desktop) */}
      <div className="relative z-20 w-full px-4 sm:px-8 md:px-12 lg:px-16 xl:px-24 pb-12 sm:pb-20 pt-2 sm:pt-6 text-center">
        <p className="text-[11px] sm:text-[12px] text-white/55 mb-5 sm:mb-8 tracking-wide font-medium">
          Trusted by students preparing for
        </p>

        <div className="grid grid-cols-3 gap-x-4 gap-y-4 sm:flex sm:flex-wrap sm:justify-center items-center sm:gap-10 md:gap-14 opacity-80">
          <div className="text-base sm:text-xl font-bold tracking-tight text-white/85 hover:text-white transition-all">Google</div>
          <div className="text-base sm:text-xl font-bold font-serif tracking-tight text-white/85 hover:text-white transition-all">amazon</div>
          <div className="text-base sm:text-xl font-bold flex items-center justify-center gap-1.5 sm:gap-2 text-white/85 hover:text-white transition-all">
            <div className="grid grid-cols-2 gap-0.5 shrink-0">
              <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 bg-white" />
              <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 bg-white" />
              <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 bg-white" />
              <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 bg-white" />
            </div>
            Microsoft
          </div>
          <div className="text-base sm:text-2xl font-bold tracking-tight text-white/85 hover:text-white transition-all">Adobe</div>
          <div className="text-base sm:text-xl font-bold tracking-tight text-white/85 hover:text-white transition-all">Apple</div>
          <div className="text-base sm:text-xl tracking-tight text-white/85 hover:text-white transition-all">Meta</div>
          <div className="text-base sm:text-xl font-bold tracking-tight text-red-500/85 hover:text-red-500 transition-all">NETFLIX</div>
          <div className="text-base sm:text-xl font-bold tracking-tight text-white/85 hover:text-white transition-all">Uber</div>
          <div className="text-sm sm:text-lg font-bold tracking-widest text-white/85 hover:text-white transition-all">SAMSUNG</div>
          <div className="hidden sm:block text-xl font-bold tracking-tight text-white/85 hover:text-white transition-all">
            Linked<span className="bg-blue-600 text-white px-1 rounded-sm ml-0.5">in</span>
          </div>
          <div className="hidden sm:block text-sm font-medium text-white/50 italic">and more...</div>
        </div>
      </div>

      {/* Drafts Section for Expired Tests */}
      {expiredTests.length > 0 && (
        <section className="relative z-20 w-full px-6 md:px-12 lg:px-16 xl:px-24 py-14 border-t border-white/10">
          <div className="max-w-7xl mx-auto">
            <h3 className="text-xl font-bold text-white/75 mb-8 flex items-center gap-2">
              <FileText className="w-5 h-5 text-white/50" /> Drafts{' '}
              <span className="text-sm font-normal text-white/50 ml-2">(Expired Announcements)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {expiredTests.map((t) => (
                <div key={t.id} className="liquid-glass p-6 rounded-2xl opacity-75">
                  <h4 className="font-bold text-white text-lg mb-2">{t.title}</h4>
                  <p className="text-sm text-white/60 font-mono">
                    Expired: {t.assignDate ? `${t.assignDate} at ${t.assignTime}` : 'N/A'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </motion.div>
  );
}
