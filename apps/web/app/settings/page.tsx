'use client';

import * as React from 'react';
import { Bell, Bot, Clock, FolderGit2, Save } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';

export default function SettingsPage() {
  const { settings, updateSettings } = useAppState();
  const [form, setForm] = React.useState(settings);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(form);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Settings
          </h1>
          <p className="mt-1 text-sm font-medium text-[#111111]/80">
            Timezone, default IST slots, origin-paper-kit path, alerts, and autopilot rules.
          </p>
        </div>

        <Button type="submit" variant="primary" size="lg">
          <Save className="h-4 w-4" aria-hidden="true" />
          Save settings
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5" aria-hidden="true" />
              <CardTitle>Timezone & Default Slots</CardTitle>
            </div>
            <Badge className="bg-[#7CC4FF] font-mono">{form.timezone}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="slot-yt" className="mb-1.5">
                  YouTube slot (IST)
                </Label>
                <Input
                  id="slot-yt"
                  type="time"
                  value={form.youtubeSlotIst}
                  onChange={(e) =>
                    setForm({ ...form, youtubeSlotIst: e.target.value })
                  }
                  className="font-mono"
                />
              </div>
              <div>
                <Label htmlFor="slot-ig" className="mb-1.5">
                  Instagram slot (IST)
                </Label>
                <Input
                  id="slot-ig"
                  type="time"
                  value={form.instagramSlotIst}
                  onChange={(e) =>
                    setForm({ ...form, instagramSlotIst: e.target.value })
                  }
                  className="font-mono"
                />
              </div>
              <div>
                <Label htmlFor="slot-wknd" className="mb-1.5">
                  Weekend test (IST)
                </Label>
                <Input
                  id="slot-wknd"
                  type="time"
                  value={form.weekendSlotIst}
                  onChange={(e) =>
                    setForm({ ...form, weekendSlotIst: e.target.value })
                  }
                  className="font-mono"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="default-privacy" className="mb-1.5">
                Default YouTube privacy
              </Label>
              <Select
                id="default-privacy"
                value={form.defaultYtPrivacy}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultYtPrivacy: e.target.value as
                      | 'private'
                      | 'unlisted'
                      | 'public',
                  })
                }
              >
                <option value="private">Private (until audit approved)</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-5 w-5" aria-hidden="true" />
              <CardTitle>origin-paper-kit Integration</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="kit-dir" className="mb-1.5">
                Runtime KIT_DIR path
              </Label>
              <Input
                id="kit-dir"
                value={form.kitDir}
                onChange={(e) => setForm({ ...form, kitDir: e.target.value })}
                className="font-mono"
              />
              <p className="mt-1.5 text-xs font-medium text-[#111111]/80">
                Kit renders are read from `KIT_DIR` at runtime; kit files are never copied into this repository.
              </p>
            </div>

            <div>
              <Label htmlFor="missed-policy" className="mb-1.5">
                If worker restarts after scheduled time
              </Label>
              <Select
                id="missed-policy"
                value={form.missedJobPolicy}
                onChange={(e) =>
                  setForm({
                    ...form,
                    missedJobPolicy: e.target.value as
                      | 'run_late'
                      | 'mark_failed',
                  })
                }
              >
                <option value="run_late">
                  Run late within grace window (otherwise mark failed)
                </option>
                <option value="mark_failed">
                  Always mark missed jobs as failed
                </option>
              </Select>
            </div>

            {form.missedJobPolicy === 'run_late' && (
              <div>
                <Label htmlFor="missed-grace" className="mb-1.5">
                  Run-late grace window (minutes, default 120 = 2 hours)
                </Label>
                <Input
                  id="missed-grace"
                  type="number"
                  min={1}
                  max={1440}
                  value={form.missedGraceMinutes}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      missedGraceMinutes: Math.max(
                        1,
                        Math.min(1440, Number(e.target.value) || 120)
                      ),
                    })
                  }
                  className="font-mono"
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5" aria-hidden="true" />
              <div>
                <CardTitle>Failure & Expiry Alerts</CardTitle>
                <CardDescription>
                  Notify when a job fails or a token expires within 5 days.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={form.alertsTelegramEnabled}
                onChange={(e) =>
                  setForm({ ...form, alertsTelegramEnabled: e.target.checked })
                }
                className="h-5 w-5 accent-[#111111]"
              />
              Telegram bot alerts
            </label>
            <Input
              aria-label="Telegram bot handle"
              value={form.alertsTelegramHandle}
              onChange={(e) =>
                setForm({ ...form, alertsTelegramHandle: e.target.value })
              }
              className="font-mono"
            />

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={form.alertsEmailEnabled}
                onChange={(e) =>
                  setForm({ ...form, alertsEmailEnabled: e.target.checked })
                }
                className="h-5 w-5 accent-[#111111]"
              />
              Email alerts (Resend)
            </label>
            <Input
              aria-label="Alert email address"
              type="email"
              value={form.alertsEmailAddress}
              onChange={(e) =>
                setForm({ ...form, alertsEmailAddress: e.target.value })
              }
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5" aria-hidden="true" />
              <div>
                <CardTitle>Autopilot Rules</CardTitle>
                <CardDescription>
                  Queue newly imported kit renders into the next free IST slot.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="nb-card-sm flex min-h-[48px] cursor-pointer items-center gap-3 bg-[#FFF6E5] p-3 text-sm font-bold">
              <input
                type="checkbox"
                checked={form.autopilotEnabled}
                onChange={(e) =>
                  setForm({ ...form, autopilotEnabled: e.target.checked })
                }
                className="h-5 w-5 accent-[#111111]"
              />
              Enable autopilot for fresh kit renders
            </label>

            <label className="nb-card-sm flex min-h-[48px] cursor-pointer items-center gap-3 bg-[#FFF6E5] p-3 text-sm font-bold">
              <input
                type="checkbox"
                checked={form.autopilotApproveFirst}
                onChange={(e) =>
                  setForm({ ...form, autopilotApproveFirst: e.target.checked })
                }
                className="h-5 w-5 accent-[#111111]"
              />
              Require manual approval before scheduling (drafts)
            </label>

            <div>
              <Label htmlFor="autopilot-max-per-day" className="mb-1.5">
                Max autopilot posts per account / day
              </Label>
              <Input
                id="autopilot-max-per-day"
                type="number"
                min={1}
                max={20}
                value={form.autopilotMaxPerDay}
                onChange={(e) =>
                  setForm({
                    ...form,
                    autopilotMaxPerDay: Math.max(
                      1,
                      Math.min(20, Number(e.target.value) || 2)
                    ),
                  })
                }
                className="font-mono"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
