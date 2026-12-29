import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Globe2, Instagram } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VoiceMicButton } from '@/components/ui/VoiceMicButton';
import { normalizeSpokenHandle } from '@/lib/voiceProfileParse';
import { Label } from '@/components/ui/label';
import { applicantLinksError, storedApplicantLink } from '@/lib/applicantLinks';

interface Props {
  socialProfile: string;
  website: string;
  verifiedEmail: string | null;
  updateLinks: (links: { socialProfile: string; website: string }) => void;
  onNext: () => void;
  onBack: () => void;
}

export default function OnboardingProof({ socialProfile, website, verifiedEmail, updateLinks, onNext, onBack }: Props) {
  const [social, setSocial] = useState(socialProfile);
  const [site, setSite] = useState(website);
  const [error, setError] = useState('');

  const continueToOath = (event: FormEvent) => {
    event.preventDefault();
    const validation = applicantLinksError(social, site);
    if (validation) {
      setError(validation);
      return;
    }
    if (!social.trim() && !verifiedEmail) {
      setError('Verify your signup email before submitting a website-only application.');
      return;
    }
    updateLinks({
      socialProfile: storedApplicantLink('social_profile', social),
      website: storedApplicantLink('website', site),
    });
    setError('');
    onNext();
  };

  return (
    <div className="min-h-[100dvh] bg-background px-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-10">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        className="mx-auto w-full min-w-0 max-w-lg">
        <p className="mb-2 text-sm font-medium text-primary">Step 4 of 5</p>
        <h1 className="font-display text-3xl text-foreground md:text-4xl">Show us your work</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Before we approve your application, we review the person and the creative work behind it.
          A public social profile or a website is enough. You do not need both. An Instagram handle like @yourname is fine.
        </p>

        <form onSubmit={continueToOath} className="mt-8 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="application-social" className="flex items-center gap-2 leading-snug">
              <Instagram className="h-4 w-4 shrink-0" /> Social media profile (optional if you add a website)
            </Label>
            <div className="relative">
              <Input id="application-social" type="text" inputMode="url" autoCapitalize="none"
                autoComplete="username" placeholder="@yourname or instagram.com/yourname"
                value={social} maxLength={500}
                onChange={(event) => { setSocial(event.target.value); updateLinks({ socialProfile: event.target.value, website: site }); setError(''); }}
                className="h-12 pr-11" aria-invalid={Boolean(error) || undefined}
                aria-describedby="review-links-hint" />
              <div className="absolute right-2 top-1/2 -translate-y-1/2">
                <VoiceMicButton
                  ariaLabel="Speak your social handle"
                  onTranscript={(text) => {
                    const normalized = normalizeSpokenHandle(text);
                    setSocial(normalized);
                    updateLinks({ socialProfile: normalized, website: site });
                    setError('');
                  }}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Instagram, TikTok, YouTube, LinkedIn, or another public creative profile. A handle or a full URL both work.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="application-website" className="flex items-center gap-2 leading-snug">
              <Globe2 className="h-4 w-4 shrink-0" /> Website or portfolio (optional if you add a social profile)
            </Label>
            <div className="relative">
              <Input id="application-website" type="text" inputMode="url" autoCapitalize="none"
                autoComplete="url" placeholder="https://yourportfolio.com"
                value={site} maxLength={500}
                onChange={(event) => { setSite(event.target.value); updateLinks({ socialProfile: social, website: event.target.value }); setError(''); }}
                className="h-12 pr-11" aria-invalid={Boolean(error) || undefined}
                aria-describedby="review-links-hint" />
              <div className="absolute right-2 top-1/2 -translate-y-1/2">
                <VoiceMicButton
                  ariaLabel="Speak your website URL"
                  onTranscript={(text) => {
                    const normalized = normalizeSpokenHandle(text);
                    setSite(normalized);
                    updateLinks({ socialProfile: social, website: normalized });
                    setError('');
                  }}
                />
              </div>
            </div>
          </div>

          <p id="review-links-hint" className="text-sm text-muted-foreground">
            At least one is required — a social profile or a website, not both. A hosted portfolio is welcome; you do not need your own domain. If you provide only a website, your verified account email is your review contact.
          </p>
          <div className="rounded-xl border border-border/70 p-3 text-sm" aria-label="Application contact email">
            <p className="font-medium text-foreground">Application contact email</p>
            <p className="mt-1 break-all text-muted-foreground">{verifiedEmail || 'Email verification required'}</p>
            <p className="mt-1 text-xs text-muted-foreground">Contact details come from your verified ETHER account, not from the public links.</p>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="flex items-center gap-3 pt-3 max-[359px]:flex-col-reverse max-[359px]:items-stretch">
            <Button type="button" variant="outline" className="h-12" onClick={onBack}>
              <ArrowLeft className="mr-1 h-4 w-4" /> Back
            </Button>
            <Button type="submit" className="h-12 flex-1 max-[359px]:w-full max-[359px]:flex-none">
              Continue to oath <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
