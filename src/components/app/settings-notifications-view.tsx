'use client';

import { useEffect, useState } from 'react';
import { Bell, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Switch } from '@/components/ui/switch';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';

interface Preference {
  category: string;
  label: string;
  description: string;
  inApp: boolean;
  email: boolean;
  defaultEmail: boolean;
}

export function NotificationPreferencesView() {
  const { data, error, loading, reload } = useApi<{ preferences: Preference[] }>('/api/notifications/preferences');
  const [prefs, setPrefs] = useState<Preference[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.preferences) {
      setPrefs(data.preferences);
      setDirty(false);
    }
  }, [data]);

  function update(category: string, key: 'inApp' | 'email', value: boolean) {
    setPrefs((current) => current.map((pref) => (pref.category === category ? { ...pref, [key]: value } : pref)));
    setDirty(true);
    setSaveError(null);
  }

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const result = await apiFetch<{ preferences: Preference[]; message: string }>('/api/notifications/preferences', {
        method: 'PUT',
        body: { preferences: prefs.map(({ category, inApp, email }) => ({ category, inApp, email })) },
      });
      setPrefs(result.preferences);
      setDirty(false);
      toast.success(result.message);
    } catch (err) {
      setSaveError(errorMessage(err, 'We could not save your notification preferences.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="settings-notifications">
      <PageHeader
        title="Notifications"
        description="Choose how Weblance keeps you informed. In-app notifications always appear in your notification center when enabled; email copies are sent to your account address."
      />

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Notification preferences</CardTitle>
            <CardDescription>Security alerts about your own account are always delivered in-app.</CardDescription>
          </div>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={reload}
            aria-label="Reload notification preferences"
            loading={loading && prefs.length > 0}
          >
            {!(loading && prefs.length > 0) ? <RefreshCw aria-hidden="true" /> : null}
          </Button>
        </CardHeader>
        <CardContent>
          {loading && prefs.length === 0 ? (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="skeleton h-16 rounded-card" />
              ))}
            </div>
          ) : error && prefs.length === 0 ? (
            <EmptyState
              icon={RefreshCw}
              title="We couldn't load your preferences"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {saveError ? <FormAlert>{saveError}</FormAlert> : null}
              <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase tracking-wide text-subtle-foreground">
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Category</th>
                      <th scope="col" className="w-28 py-2.5 pr-4 text-center font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <Bell className="size-3.5" aria-hidden="true" /> In-app
                        </span>
                      </th>
                      <th scope="col" className="w-28 py-2.5 text-center font-semibold">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {prefs.map((pref) => (
                      <tr key={pref.category}>
                        <td className="py-3.5 pr-4 align-top">
                          <p className="font-semibold text-foreground">{pref.label}</p>
                          <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{pref.description}</p>
                        </td>
                        <td className="py-3.5 pr-4 text-center align-middle">
                          <Switch
                            checked={pref.inApp}
                            onCheckedChange={(checked) => update(pref.category, 'inApp', checked)}
                            aria-label={`${pref.label}: in-app notifications`}
                            data-testid={`pref-${pref.category}-inapp`}
                          />
                        </td>
                        <td className="py-3.5 text-center align-middle">
                          <Switch
                            checked={pref.email}
                            onCheckedChange={(checked) => update(pref.category, 'email', checked)}
                            aria-label={`${pref.label}: email notifications`}
                            data-testid={`pref-${pref.category}-email`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <Button onClick={() => void save()} loading={saving} disabled={!dirty} data-testid="preferences-save">
                  Save preferences
                </Button>
                {dirty ? <span className="text-[13px] text-warning-foreground">You have unsaved changes.</span> : null}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
