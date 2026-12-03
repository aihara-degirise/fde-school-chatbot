import { FAQ_ITEMS } from "../constants";

type Props = {
  onSelect: (question: string) => void;
};

export function FaqButtons({ onSelect }: Props) {
  return (
    <section aria-labelledby="faq-heading" className="w-full">
      <h2 id="faq-heading" className="mb-3 text-sm font-medium text-muted">
        よくある質問
      </h2>
      <ul className="grid grid-cols-2 gap-2 sm:gap-3">
        {FAQ_ITEMS.map(({ label, question, icon: Icon }) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => onSelect(question)}
              className="flex min-h-14 w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-3 text-left text-sm font-medium text-foreground transition-colors hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:scale-[0.98] sm:px-4"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0 text-brand" />
              {label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
