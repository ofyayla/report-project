// Bu loading, metrics sayfasi yuklenirken gecis animasyonunu gosterir.

export default function Loading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="size-6 animate-spin rounded-full border-2 border-[color:var(--accent)] border-t-transparent" />
    </div>
  );
}
