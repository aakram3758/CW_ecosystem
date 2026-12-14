import { useEffect, type ReactNode } from 'react';
import { BackHandler, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { formatPhone, normalizePhone } from '@/data/auth-api';
import { openPrivacy, requestAccount } from '@/data/legal';
import { usePreferences } from '@/providers/preferences';
import { showAppAlert } from '@/ui/app-alert';
import { AuthCard, AuthField, AuthHero } from '@/ui/auth-shell';
import { Button, Label, Screen, TextLink } from '@/ui/components';

/**
 * «ليس لديك حساب؟» — a store asking for an account. Nothing is created or stored here: the button
 * opens a ready email to the company, and Operations reviews it and sends the sign-in details by
 * hand. The app cannot know whether the email was sent, so it never says that it was.
 */
export function SignUpForm({ onClose }: { onClose: () => void }): ReactNode {
  const { copy, colors } = usePreferences();
  const t = copy.shared;
  const text = z.string().trim().min(1, t.suRequired).max(120);
  const form = useForm({
    resolver: zodResolver(z.object({
      company: text, branchNumber: z.string().trim().max(20), city: text, district: text, contact: text,
      mobile: z.string().refine(value => !!normalizePhone(value), copy.branch.errPhone),
      notes: z.string().trim().max(500),
    })),
    defaultValues: { company: '', branchNumber: '', city: '', district: '', contact: '', mobile: '', notes: '' },
  });

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => subscription.remove();
  }, [onClose]);

  const submit = form.handleSubmit(async values => {
    const opened = await requestAccount([
      [t.suCompany, values.company], [t.suBranchNo, values.branchNumber], [t.suCity, values.city],
      [t.suDistrict, values.district], [t.suContact, values.contact],
      [t.suMobile, normalizePhone(values.mobile)!], [t.suNotes, values.notes],
    ], copy);
    // What was typed stays, so a person who came back without sending can open the email again.
    if (opened) showAppAlert({ title: t.suNextT, body: t.suNextB });
  });

  const field = (name: 'company' | 'branchNumber' | 'city' | 'district' | 'contact' | 'notes', label: string) =>
    <Controller control={form.control} name={name} render={({ field, fieldState }) =>
      <AuthField label={label} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur}
        error={fieldState.error?.message} maxLength={name === 'notes' ? 500 : name === 'branchNumber' ? 20 : 120} />} />;

  return <Screen edges={['bottom']} contentStyle={{ padding: 0, gap: 0, paddingBottom: 40 }}>
    <AuthHero title={t.suTitle} sub={t.suSub} />
    <AuthCard>
      {field('company', t.suCompany)}
      {field('branchNumber', t.suBranchNo)}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>{field('city', t.suCity)}</View>
        <View style={{ flex: 1, minWidth: 0 }}>{field('district', t.suDistrict)}</View>
      </View>
      {field('contact', t.suContact)}
      <Controller control={form.control} name="mobile" render={({ field, fieldState }) =>
        <AuthField label={t.suMobile} prefixBox={t.phonePrefix} value={field.value}
          onChangeText={value => field.onChange(formatPhone(value))} onBlur={field.onBlur}
          error={fieldState.error?.message} placeholder={t.phonePlaceholder} keyboardType="phone-pad"
          autoComplete="tel-national" />} />
      {field('notes', t.suNotes)}
      <Label style={{ fontSize: 13, color: colors.muted }}>{t.suHow}</Label>
      <Button variant="branch" label={t.suSend} disabled={form.formState.isSubmitting} onPress={() => void submit()} />
      <TextLink label={t.suHave} onPress={onClose} />
    </AuthCard>
    <View style={{ marginTop: 14, alignItems: 'center' }}>
      <TextLink label={t.privacy} onPress={openPrivacy} />
    </View>
  </Screen>;
}
