import { cn } from "cn";

/** Frameless PersonaStudio mark: human voice bubble + terracotta AI spark reply bubble. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <path
        d="M2 7C2 4.24 4.24 2 7 2H18C20.76 2 23 4.24 23 7V13C23 15.76 20.76 18 18 18H9L4 21.8V17.4C2.76 16.36 2 14.77 2 13V7Z"
        className="fill-[#18181B] dark:fill-[#FAF9F6]"
      />
      <path
        d="M8 8V12M12.5 6V14M17 8V12"
        className="stroke-[#FAF9F6] dark:stroke-[#18181B]"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M13 13H25C27.76 13 30 15.24 30 18V22.5C30 25.26 27.76 27.5 25 27.5H24V30.8L19.5 27.5H13C10.24 27.5 8 25.26 8 22.5V18C8 15.24 10.24 13 13 13Z"
        className="fill-[#D95D39] stroke-[#FAF9F6] dark:fill-[#E26A46] dark:stroke-[#111114]"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M19 15.5L20.3 19L23.8 20.3L20.3 21.6L19 25.1L17.7 21.6L14.2 20.3L17.7 19L19 15.5Z"
        fill="#FAF9F6"
      />
    </svg>
  );
}
