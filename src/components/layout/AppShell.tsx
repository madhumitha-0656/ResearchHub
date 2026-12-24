import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  FilePlus2,
  Users,
  FileText,
  BookOpenCheck,
  Database,
  Send,
  MessageSquareText,
  GraduationCap,
  Bell,
  BarChart3,
  UserCircle,
  Settings,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  BookOpen,
  ChevronRight,
  Compass,
  Library,
  MessageSquare,
  ClipboardCheck,
  Shield,
  Search,
} from 'lucide-react';
import type { NavRoute, ResearcherProfile } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { Avatar } from '../ui/Primitives.tsx';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: string[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'analytics', label: 'Research Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Research Work',
    items: [
      { id: 'projects', label: 'My Research Projects', icon: FolderKanban },
      { id: 'create-project', label: 'Create New Research', icon: FilePlus2 },
      { id: 'collaborations', label: 'Collaborations', icon: Users },
      { id: 'inquiries', label: 'Inquiries', icon: MessageSquare },
    ],
  },
  {
    label: 'Scholarly Output',
    items: [
      { id: 'papers', label: 'Research Papers', icon: FileText },
      { id: 'publications', label: 'Publications', icon: BookOpenCheck },
      { id: 'datasets', label: 'Datasets', icon: Database },
      { id: 'discovery', label: 'Dataset Discovery', icon: Compass },
      { id: 'library', label: 'Research Library', icon: Library },
      { id: 'submissions', label: 'Submissions', icon: Send },
    ],
  },
  {
    label: 'Review & Guidance',
    items: [
      { id: 'feedback', label: 'Reviewer Feedback', icon: MessageSquareText },
      { id: 'reviewer', label: 'Reviewer Workspace', icon: ClipboardCheck, roles: ['REVIEWER', 'ADMIN'] },
      { id: 'mentors', label: 'Mentor Communication', icon: GraduationCap },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'admin', label: 'Admin Console', icon: Shield, roles: ['ADMIN'] },
    ],
  },
  {
    label: 'Account',
    items: [
      { id: 'profile', label: 'Researcher Profile', icon: UserCircle },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ROUTE_LABELS: Record<NavRoute, string> = {
  dashboard: 'Dashboard',
  analytics: 'Research Analytics',
  projects: 'My Research Projects',
  'create-project': 'Create New Research',
  collaborations: 'Collaborations',
  inquiries: 'Inquiries',
  papers: 'Research Papers',
  publications: 'Publications',
  datasets: 'Datasets',
  discovery: 'Dataset Discovery',
  library: 'Research Library',
  submissions: 'Submissions',
  feedback: 'Reviewer Feedback',
  reviewer: 'Reviewer Workspace',
  mentors: 'Mentor Communication',
  admin: 'Admin Console',
  notifications: 'Notifications',
  profile: 'Researcher Profile',
  settings: 'Settings',
};

interface SearchResults {
  projects: Array<{ id: number; title: string; domain: string; status: string }>;
  papers: Array<{ id: number; title: string; domain: string; status: string }>;
  datasets: Array<{ id: number; title: string; category: string; accessLevel: string }>;
  savedLibrary: Array<{ id: number; title: string; sourceLabel: string; doi: string }>;
  researchers: Array<{ userId: number; fullName: string; institution: string; domain: string }>;
}

export function AppShell({
  activeRoute,
  onNavigate,
  onOpenItem,
  profile,
  unreadCount,
  onLogout,
  children,
}: {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenItem?: (route: NavRoute, targetId?: number | null) => void;
  profile: ResearcherProfile | null;
  unreadCount: number;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const userRole = (profile?.role || 'RESEARCHER').toUpperCase();

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.roles || item.roles.includes(userRole)),
      })).filter((group) => group.items.length > 0),
    [userRole]
  );

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void apiRequest<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`)
        .then((res) => {
          setSearchResults(res);
          setSearchOpen(true);
        })
        .catch(() => setSearchResults(null));
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const openSearchHit = (route: NavRoute, id?: number | null) => {
    setSearchOpen(false);
    setSearchQuery('');
    if (onOpenItem) {
      onOpenItem(route, id ?? null);
    } else {
      onNavigate(route);
    }
  };

  const handleSelect = (route: NavRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const displayName = profile?.fullName || 'Researcher';
  const displaySub = profile?.designation || 'Academic Researcher';

  const hasAnySearchHit =
    searchResults &&
    (searchResults.projects.length > 0 ||
      searchResults.papers.length > 0 ||
      searchResults.datasets.length > 0 ||
      searchResults.savedLibrary.length > 0 ||
      searchResults.researchers.length > 0);

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand Header */}
      <div className={`h-14 flex items-center border-b border-[#E7E9ED] px-4 shrink-0 ${collapsed && !isMobile ? 'justify-center px-2' : 'justify-between'}`}>
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <div className="w-7 h-7 rounded-md bg-[#334E70] flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-white" />
          </div>
          {!collapsed || isMobile ? (
            <span className="text-[15.5px] font-semibold tracking-tight text-[#202A36] whitespace-nowrap truncate">
              ResearchHub
            </span>
          ) : null}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-md text-[#5B6472] hover:bg-[#F2F4F7]"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            {!collapsed || isMobile ? (
              <p className="px-2.5 mb-1.5 text-[11px] font-medium text-[#737B87]">
                {group.label}
              </p>
            ) : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                const showUnread = item.id === 'notifications' && unreadCount > 0;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                        collapsed && !isMobile ? 'justify-center p-2' : 'px-2.5 py-1.5'
                      } ${
                        active
                          ? 'bg-[#EEF2F7] text-[#334E70] font-semibold'
                          : 'text-[#4B5563] hover:bg-[#F4F6F8] hover:text-[#202A36] font-medium'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#334E70]' : 'text-[#737B87]'}`} />
                      {!collapsed || isMobile ? (
                        <>
                          <span className="truncate flex-1 text-left">{item.label}</span>
                          {showUnread ? (
                            <span className="text-[11px] font-mono tabular-nums text-[#334E70] font-medium">
                              {unreadCount}
                            </span>
                          ) : null}
                        </>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Researcher Profile Footer */}
      <div className="border-t border-[#E7E9ED] p-3 shrink-0 space-y-2">
        <button
          type="button"
          onClick={() => handleSelect('profile')}
          className={`w-full flex items-center gap-2.5 rounded-md p-1.5 hover:bg-[#F4F6F8] transition-colors cursor-pointer ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
          title="Open researcher profile"
        >
          <Avatar src={profile?.avatarUrl} name={displayName} size="sm" />
          {!collapsed || isMobile ? (
            <div className="min-w-0 text-left flex-1">
              <p className="text-[12.5px] font-semibold text-[#202A36] truncate">{displayName}</p>
              <p className="text-[11px] text-[#737B87] truncate">{displaySub}</p>
            </div>
          ) : null}
        </button>

        <button
          type="button"
          onClick={onLogout}
          className={`w-full flex items-center gap-2.5 rounded-md text-[12.5px] font-medium text-[#5B6472] hover:text-[#993838] hover:bg-[#FAF0F0] transition-colors cursor-pointer ${
            collapsed && !isMobile ? 'justify-center p-2' : 'px-2.5 py-1.5'
          }`}
          title="Sign out"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed || isMobile ? <span>Log out</span> : null}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8F9FA] text-[#202A36]">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-[#E7E9ED] bg-white sticky top-0 h-screen shrink-0 transition-all duration-150 ${
          collapsed ? 'w-[64px]' : 'w-[252px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#202A36]/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full border-r border-[#E7E9ED] shadow-lg">
            {sidebarContent(true)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 sticky top-0 z-30 bg-white border-b border-[#E7E9ED] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-1.5 rounded-md text-[#5B6472] hover:bg-[#F2F4F7] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="hidden md:inline-flex p-1.5 rounded-md text-[#5B6472] hover:bg-[#F2F4F7] cursor-pointer"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-[#737B87] hover:text-[#202A36] whitespace-nowrap shrink-0 cursor-pointer"
              >
                ResearchHub
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#A0A7B2] shrink-0" />
              <span className="font-medium text-[#202A36] truncate">
                {ROUTE_LABELS[activeRoute]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Global Search */}
            <div ref={searchBoxRef} className="relative hidden sm:block w-56 lg:w-72">
              <Search className="w-3.5 h-3.5 text-[#737B87] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => searchResults && setSearchOpen(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workspace…"
                aria-label="Global workspace search"
                className="w-full pl-8 pr-3 py-1.5 text-[12.5px] bg-[#F8F9FA] border border-[#E7E9ED] rounded-md text-[#202A36] placeholder:text-[#8E96A2] focus:bg-white focus:border-[#334E70] focus:outline-none"
              />
              {searchOpen && searchResults ? (
                <div className="absolute right-0 mt-1.5 w-80 max-w-[90vw] max-h-96 overflow-y-auto bg-white border border-[#E7E9ED] rounded-md shadow-lg p-2 z-50 text-[12.5px]">
                  {!hasAnySearchHit ? (
                    <p className="px-3 py-4 text-center text-[#737B87]">No matches found.</p>
                  ) : (
                    <div className="space-y-2">
                      {searchResults.projects.length > 0 ? (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-[#737B87]">Projects</p>
                          {searchResults.projects.map((p) => (
                            <button
                              key={`p-${p.id}`}
                              type="button"
                              onClick={() => openSearchHit('projects', p.id)}
                              className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[#F4F6F8] cursor-pointer"
                            >
                              <p className="font-medium text-[#202A36] truncate">{p.title}</p>
                              <p className="text-[11px] text-[#737B87]">{p.domain} · {p.status}</p>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {searchResults.papers.length > 0 ? (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-[#737B87]">Papers</p>
                          {searchResults.papers.map((p) => (
                            <button
                              key={`pa-${p.id}`}
                              type="button"
                              onClick={() => openSearchHit('papers', p.id)}
                              className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[#F4F6F8] cursor-pointer"
                            >
                              <p className="font-medium text-[#202A36] truncate">{p.title}</p>
                              <p className="text-[11px] text-[#737B87]">{p.domain} · {p.status}</p>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {searchResults.datasets.length > 0 ? (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-[#737B87]">Datasets</p>
                          {searchResults.datasets.map((d) => (
                            <button
                              key={`d-${d.id}`}
                              type="button"
                              onClick={() => openSearchHit('datasets', d.id)}
                              className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[#F4F6F8] cursor-pointer"
                            >
                              <p className="font-medium text-[#202A36] truncate">{d.title}</p>
                              <p className="text-[11px] text-[#737B87]">{d.category}</p>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {searchResults.savedLibrary.length > 0 ? (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-[#737B87]">Saved Library</p>
                          {searchResults.savedLibrary.map((s) => (
                            <button
                              key={`s-${s.id}`}
                              type="button"
                              onClick={() => openSearchHit('library')}
                              className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[#F4F6F8] cursor-pointer"
                            >
                              <p className="font-medium text-[#202A36] truncate">{s.title}</p>
                              <p className="text-[11px] text-[#737B87]">{s.sourceLabel}</p>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {searchResults.researchers.length > 0 ? (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-[#737B87]">Researchers</p>
                          {searchResults.researchers.map((r) => (
                            <button
                              key={`r-${r.userId}`}
                              type="button"
                              onClick={() => openSearchHit('collaborations')}
                              className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[#F4F6F8] cursor-pointer"
                            >
                              <p className="font-medium text-[#202A36] truncate">{r.fullName}</p>
                              <p className="text-[11px] text-[#737B87]">{r.institution || r.domain}</p>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium text-[#5B6472] hover:text-[#202A36] hover:bg-[#F2F4F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              <span className="hidden sm:inline">Notifications</span>
              {unreadCount > 0 ? (
                <span className="font-mono tabular-nums text-[11px] font-medium text-[#334E70]">
                  ({unreadCount})
                </span>
              ) : null}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
