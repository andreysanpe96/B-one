/** Logo de la empresa: la B con el rayo. Toma el color del texto. */
export const Mark = () => (
  <svg className="mark" viewBox="188 116 692 811" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d="M188 116H672C775 116 853 190 853 305C853 395 800 455 722 480C820 510 880 575 880 680C880 830 780 927 630 927H188ZM361 276V895H374L473 573H400L529 276ZM580 276L534 441H578C630 441 665 405 665 350C665 305 645 276 600 276ZM562 573L449 776H585C645 776 685 730 685 670C685 615 645 573 592 573Z" />
  </svg>
);

export const Logo = () => <span className="logo" role="img" aria-label="B'ONE"><Mark /></span>;
