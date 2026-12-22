import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import type { ResearcherProfile, UserSettings } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { changeAccountPassword, sendResetEmail } from '../../lib/firebase.ts';
import {
  PageHeader,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function SettingsView({
  settings,
  profile,
  onRefresh,
  onLogout,
  notify,
}: {
  settings: UserSettings;
  profile: ResearcherProfile | null;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [form, setForm] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await onRefresh();
      notify('success', 'Preferences saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      notify('error', 'New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('error', 'Passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await changeAccountPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      notify('success', 'Account password updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update password.';
      if (msg.includes('requires-recent-login')) {
        notify('error', 'For security, please sign out and sign in again before changing your password.');
      } else {
        notify('error', 'Password changes apply to email/password accounts. Google sign-in users manage passwords through Google.');
      }
    } finally {
      setPwBusy(false);
    }
  };

  const handleSendReset = async () => {
    if (!profile?.email) return;
    try {
      await sendResetEmail(profile.email);
      notify('success', `Password reset instructions requested for ${profile.email}.`);
    } catch {
      notify('error', 'Unable to send reset email for this account type.');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Settings"
        description="Configure account preferences, notification digests, default data access permissions, and security."
      />

      {/* Notification & Privacy Preferences */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
        <div className="p-6 space-y-4">
          <h2 className="text-[15px] font-semibold text-[#202A36]">Notification Preferences</h2>
          <div className="space-y-3 text-[13.5px]">
            {[
              { key: 'emailNotifications' as const, label: 'Email notifications for account updates' },
              { key: 'deadlineReminders' as const, label: 'Upcoming milestone and revision deadline reminders' },
              { key: 'reviewerAlerts' as const, label: 'Alerts when reviewer feedback is posted' },
              { key: 'collaborationAlerts' as const, label: 'Collaboration invitations and team activity' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="text-[#202A36]">{item.label}</span>
                <input
                  type="checkbox"
                  checked={form[item.key]}
                  onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-[#334E70]"
                />
              </label>
            ))}
          </div>

          <div className="pt-2 max-w-xs">
            <label htmlFor="set-digest" className={labelClass}>Activity digest frequency</label>
            <select
              id="set-digest"
              value={form.digestFrequency}
              onChange={(e) => setForm({ ...form, digestFrequency: e.target.value })}
              className={inputClass}
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Bi-weekly">Bi-weekly</option>
              <option value="Off">Off</option>
            </select>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <h2 className="text-[15px] font-semibold text-[#202A36]">Privacy & Data Access</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-vis" className={labelClass}>Profile visibility</label>
              <select
                id="set-vis"
                value={form.profileVisibility}
                onChange={(e) => setForm({ ...form, profileVisibility: e.target.value })}
                className={inputClass}
              >
                <option value="Public">Public (Anyone + directory)</option>
                <option value="Academic Network">Academic Network (Signed-in researchers)</option>
                <option value="Private">Private (Hidden from directory)</option>
              </select>
              <p className="mt-1 text-[11.5px] text-[#737B87]">
                Controls who can discover your academic profile. Private projects, papers, and phone numbers are never shared publicly.
              </p>
            </div>
            <div>
              <label htmlFor="set-ds" className={labelClass}>Default access for new datasets</label>
              <select
                id="set-ds"
                value={form.datasetDefaultAccess}
                onChange={(e) => setForm({ ...form, datasetDefaultAccess: e.target.value })}
                className={inputClass}
              >
                <option value="Private">Private</option>
                <option value="Restricted">Restricted</option>
                <option value="Public">Public</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 text-[13.5px] cursor-pointer">
            <span className="text-[#202A36]">Display ORCID identifier in collaboration directory</span>
            <input
              type="checkbox"
              checked={form.orcidPublicSync}
              onChange={(e) => setForm({ ...form, orcidPublicSync: e.target.checked })}
              className="w-4 h-4 accent-[#334E70]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 text-[13.5px] cursor-pointer">
            <span className="text-[#202A36]">Display email address in researcher directory</span>
            <input
              type="checkbox"
              checked={Boolean(form.showEmailInDirectory)}
              onChange={(e) => setForm({ ...form, showEmailInDirectory: e.target.checked })}
              className="w-4 h-4 accent-[#334E70]"
            />
          </label>
        </div>

        <div className="px-6 py-4 bg-[#F8F9FA] flex justify-end">
          <button type="submit" disabled={saving} className={primaryBtnClass}>
            {saving ? 'Saving…' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Account & Password Management */}
      <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
        <div>
          <h2 className="text-[15px] font-semibold text-[#202A36]">Account & Password Management</h2>
          <p className="text-[12.5px] text-[#737B87] mt-0.5">
            Signed in as <span className="font-mono text-[#202A36]">{profile?.email}</span> · Role: {profile?.role || 'RESEARCHER'}
          </p>
        </div>

        <form onSubmit={handlePasswordUpdate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pw-new" className={labelClass}>New password</label>
            <input
              id="pw-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="pw-confirm" className={labelClass}>Confirm new password</label>
            <input
              id="pw-confirm"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <button type="button" onClick={() => void handleSendReset()} className={secondaryBtnClass}>
              Send Password Reset Email
            </button>
            <button type="submit" disabled={pwBusy || !newPassword} className={primaryBtnClass}>
              {pwBusy ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>

      {/* Session Sign Out */}
      <section className="bg-white border border-[#E7E9ED] rounded-md p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold text-[#202A36]">Sign out of ResearchHub</h2>
          <p className="text-[12.5px] text-[#5B6472] mt-0.5">
            Ends your active researcher session on this browser.
          </p>
        </div>
        <button type="button" onClick={onLogout} className={secondaryBtnClass}>
          <LogOut className="w-4 h-4" />
          <span>Log out</span>
        </button>
      </section>
    </div>
  );
}
