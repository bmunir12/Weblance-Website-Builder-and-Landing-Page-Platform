'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Camera, MailCheck, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { useSession } from '@/components/app/session-provider';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { ALLOWED_AVATAR_TYPES, MAX_AVATAR_BYTES } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import { personNameSchema } from '@/lib/validation/common';

const schema = z.object({ name: personNameSchema });
type FormValues = z.infer<typeof schema>;

export function ProfileView() {
  const { context } = useSession();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: resolverFor<FormValues>(schema),
    defaultValues: { name: context.user.name },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await apiFetch('/api/users/me', { method: 'PATCH', body: { name: values.name } });
      toast.success('Profile updated.');
      reset({ name: values.name });
      router.refresh();
    } catch (error) {
      if (applyFieldErrors(error, setError)) return;
      setFormError(errorMessage(error, 'We could not save your profile. Please try again.'));
    }
  });

  async function uploadAvatar(file: File) {
    setUploadError(null);
    if (!(ALLOWED_AVATAR_TYPES as readonly string[]).includes(file.type)) {
      setUploadError('Upload a PNG, JPG or WebP image.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setUploadError('Profile pictures must be 2 MB or smaller.');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await apiFetch('/api/users/me/avatar', { method: 'POST', body: form });
      toast.success('Profile picture updated.');
      router.refresh();
    } catch (error) {
      setUploadError(errorMessage(error, 'We could not upload your picture. Please try again.'));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function removeAvatar() {
    setUploadError(null);
    setRemoving(true);
    try {
      await apiFetch('/api/users/me/avatar', { method: 'DELETE' });
      toast.success('Profile picture removed.');
      router.refresh();
    } catch (error) {
      setUploadError(errorMessage(error, 'We could not remove your picture. Please try again.'));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="settings-profile">
      <PageHeader
        title="Profile"
        description="Your name and photo are shown to teammates on the team page, activity log and notifications."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle>Personal information</CardTitle>
            <CardDescription>Update how you appear across Weblance.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              {formError ? <FormAlert>{formError}</FormAlert> : null}
              <Field label="Full name" htmlFor="profile-name" required error={errors.name?.message}>
                <Input
                  id="profile-name"
                  autoComplete="name"
                  maxLength={80}
                  aria-invalid={errors.name ? true : undefined}
                  {...register('name')}
                />
              </Field>
              <Field
                label="Email address"
                htmlFor="profile-email"
                hint="Your email is used to sign in and cannot be changed here. Contact support if you need to move accounts."
                labelAction={
                  context.user.emailVerified ? (
                    <Badge tone="success">
                      <MailCheck className="size-3" aria-hidden="true" /> Verified
                    </Badge>
                  ) : (
                    <Badge tone="warning">Unverified</Badge>
                  )
                }
              >
                <Input id="profile-email" value={context.user.email} readOnly disabled className="max-w-sm" />
              </Field>
              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <Button type="submit" loading={isSubmitting} disabled={!isDirty} data-testid="profile-save">
                  Save changes
                </Button>
                <Button type="button" variant="ghost" disabled={!isDirty || isSubmitting} onClick={() => reset({ name: context.user.name })}>
                  Reset
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Profile picture</CardTitle>
              <CardDescription>PNG, JPG or WebP up to 2 MB. Square images look best.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {uploadError ? <FormAlert>{uploadError}</FormAlert> : null}
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar name={context.user.name} src={context.user.avatarUrl} size="xl" />
                  <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground shadow-card">
                    <Camera className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold text-foreground">{context.user.name}</p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {context.user.avatarUrl ? 'Custom photo' : 'Using initials'}
                  </p>
                </div>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                aria-label="Choose a profile picture"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadAvatar(file);
                }}
                data-testid="avatar-input"
              />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" size="sm" loading={uploading} onClick={() => fileInput.current?.click()}>
                  {!uploading ? <Upload aria-hidden="true" /> : null}
                  {context.user.avatarUrl ? 'Replace photo' : 'Upload photo'}
                </Button>
                {context.user.avatarUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    loading={removing}
                    onClick={() => void removeAvatar()}
                    className="text-muted-foreground hover:bg-error-soft hover:text-error-foreground"
                  >
                    {!removing ? <Trash2 aria-hidden="true" /> : null}
                    Remove
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Member since</dt>
                  <dd className="font-medium text-foreground">{formatDate(context.user.createdAt)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Two-factor auth</dt>
                  <dd>
                    {context.user.twoFactorEnabled ? <Badge tone="success">Enabled</Badge> : <Badge tone="warning">Not enabled</Badge>}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Account type</dt>
                  <dd>{context.user.isPlatformAdmin ? <Badge tone="cyan">Platform admin</Badge> : <span className="font-medium text-foreground">Standard</span>}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
