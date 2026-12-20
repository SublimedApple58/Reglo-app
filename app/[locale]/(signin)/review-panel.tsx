'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Pannello destro del login: foto a tutta altezza + card recensioni che ruota
 * ogni 6s. Riproduce il design del sito marketing (reglo-landing, vista Login):
 * card esterna semitrasparente con blur, header scuro con avatar/nome/stelle e
 * corpo bianco con la citazione.
 */

type Review = {
  name: string;
  role: string;
  photo: string;
  text: string;
};

const REVIEWS: Review[] = [
  {
    name: 'Paolo',
    role: 'Titolare di autoscuola',
    photo: '/images/auth/review-paolo.png',
    text: 'I crediti guida sul quaderno erano discussioni continue. Adesso allievo e segreteria vedono lo stesso numero, aggiornato a ogni guida. Non se ne parla più, letteralmente.',
  },
  {
    name: 'Francesca',
    role: 'Segreteria',
    photo: '/images/auth/review-francesca.png',
    text: "Il telefono squillava tutto il giorno, quasi sempre per spostare o disdire una guida. Ora quel giro passa dall'app, e la Segretaria AI risponde quando siamo chiuse. Io mi occupo delle pratiche, non del centralino.",
  },
  {
    name: 'Martina',
    role: 'Istruttrice',
    photo: '/images/auth/review-martina.png',
    text: 'Mi sono ammalata un lunedì con dodici guide in settimana. Ho premuto «Sostituiscimi» e le guide sono passate ai colleghi, con gli allievi avvisati in automatico. Nessuna telefonata dal letto.',
  },
];

const ROTATE_MS = 6000;
const FADE_MS = 280;

const Star = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="#222222" aria-hidden="true">
    <path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8-6.1-3.6-6.1 3.6 1.5-6.8L2.2 9l6.9-.7L12 2z" />
  </svg>
);

const ReviewPanel = () => {
  const [index, setIndex] = useState(0);
  const [fading, setFading] = useState(false);
  const pausedRef = useRef(false);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const goTo = useCallback((next: number) => {
    setFading(true);
    if (fadeTimer.current) clearTimeout(fadeTimer.current);
    fadeTimer.current = setTimeout(() => {
      setIndex(next);
      setFading(false);
    }, FADE_MS);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (pausedRef.current) return;
      setIndex((current) => {
        goTo((current + 1) % REVIEWS.length);
        return current;
      });
    }, ROTATE_MS);

    return () => {
      clearInterval(timer);
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    };
  }, [goTo]);

  const review = REVIEWS[index];
  const fadeStyle = {
    opacity: fading ? 0 : 1,
    transition: `opacity ${FADE_MS}ms ease`,
  };

  // v2 (Airbnb): foto col raggio unico e UNA card bianca sopra, niente
  // riquadro vetro con dentro altri riquadri.
  return (
    <div className="relative flex-1 overflow-hidden rounded-[var(--radius)] bg-[#222222]">
      <Image
        src="/images/auth/login-hero.jpg"
        alt="Il team di un'autoscuola al lavoro con Reglo"
        fill
        priority
        sizes="(max-width: 1023px) 0px, 52vw"
        className="object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'linear-gradient(to bottom, rgba(0,0,0,0) 55%, rgba(0,0,0,0.28) 100%)',
        }}
      />

      <div
        onMouseEnter={() => {
          pausedRef.current = true;
        }}
        onMouseLeave={() => {
          pausedRef.current = false;
        }}
        onClick={() => goTo((index + 1) % REVIEWS.length)}
        className="absolute bottom-8 left-1/2 flex min-h-[208px] w-[440px] max-w-[calc(100%-64px)] -translate-x-1/2 cursor-pointer flex-col rounded-[var(--radius)] bg-white px-6 pb-5 pt-6 shadow-[0_6px_20px_rgba(0,0,0,0.2)]"
      >
        <div className="flex gap-[3px]" aria-label="5 stelle su 5">
          <Star />
          <Star />
          <Star />
          <Star />
          <Star />
        </div>
        <p
          className="mt-3 flex-1 text-[16px] font-normal leading-[1.5] text-[#222222]"
          style={fadeStyle}
        >
          {review.text}
        </p>
        <div className="mt-5 flex items-center gap-3">
          <div
            className="size-10 shrink-0 rounded-full bg-[#ebebeb] bg-cover bg-center"
            style={{ backgroundImage: `url("${review.photo}")`, ...fadeStyle }}
          />
          <div className="min-w-0 flex-1" style={fadeStyle}>
            <div className="truncate text-[16px] font-semibold text-[#222222]">{review.name}</div>
            <div className="truncate text-[14px] font-normal text-[#6a6a6a]">{review.role}</div>
          </div>
          <div className="flex shrink-0 gap-1.5">
            {REVIEWS.map((item, i) => (
              <button
                key={item.name}
                type="button"
                aria-label={`Recensione di ${item.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  goTo(i);
                }}
                className="size-1.5 cursor-pointer rounded-full transition-colors duration-200"
                style={{ background: i === index ? '#222222' : '#dddddd' }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReviewPanel;
