
const shapes={
trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
paste:'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9ZM8 12h8M8 16h6',
home:'M3 10 12 3l9 7v10q0 1-1 1h-5v-7H9v7H4q-1 0-1-1Z',
history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
wallet:'M19 8V4L5 6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h15V8H4m17 4h-5a2 2 0 0 0 0 4h5Z',
calc:'M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM8 6h8M8 11h.1m3.9 0h.1m3.9 0h.1M8 15h.1m3.9 0h.1m3.9 0v4M8 19h.1m3.9 0h.1',
moon:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
gear:'M10 2h4l.6 2.4 2 .9L19 4.2l2.2 3.6-1.9 1.8v2.6l2.2 2.1-2.2 3.8-2.6-.7-2 1.3L14 22h-4l-.7-3.3-2-1.3-2.6.7-2.2-3.8 2.2-2.1V9.6L2.8 7.8 5 4.2l2.4 1.1 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
bell:'M4 17h16q-2-2-2-5V9a6 6 0 1 0-12 0v3q0 3-2 5ZM10 20q2 3 4 0',
calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M8 15h.1m4 0h.1m4 0h.1',
plus:'M5 12h14M12 5v14',close:'M6 6l12 12M6 18 18 6',
clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3.5 2',
edit:'M4 16 16.5 3.5q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20l-5 1ZM14.5 5.5l4 4',
enter:'M14 3h5q2 0 2 2v14q0 2-2 2h-5M3 12h13M10 6l6 6-6 6',
meal:'M4 3v5q0 3 3 3t3-3V3M7 3v18M19 21V3q-5 2-5 11h5',
coffee:'M3 9h14v6q0 5-5 5H8q-5 0-5-5ZM17 10h2a3 3 0 0 1 0 6h-2M6 3v2m4-2v2m4-2v2',
exit:'M10 3H5q-2 0-2 2v14q0 2 2 2h5M8 12h13M15 6l6 6-6 6',
finger:'M3 9a9.5 9.5 0 0 1 18 0M5 19c2-3 1.5-5 1.7-8a5.3 5.3 0 0 1 10.6 0c0 4-.4 7 1 9M3 13v2M9 21c2-4 1-7 1-10a2 2 0 0 1 4 0c0 3-.5 6 .6 11M21 13v3',
cloud:'M6 18a5 5 0 0 1-1-9.9A7 7 0 0 1 18.4 9a4.5 4.5 0 0 1-.4 9ZM9 13l2 2 4-4',
device:'M4 4h16v13H4ZM2 20h20',
check:'M5 12l4 4 10-10',next:'M9 5l7 7-7 7',prev:'M15 5l-7 7 7 7',
list:'M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1',
up:'M4 17l6-6 4 4 7-8m-6 0h6v6',down:'M4 7l6 6 4-4 7 8m-6 0h6v-6',
info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.2',
download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
sync:'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6m6 5a9 9 0 0 1-16 4l-2-3m0 6v-6h6',
timer:'M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0M10 2h4M12 6V2m5.8 6.2L20 6m-8 8 3-4'
}
export const icon=(id,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[id]}"/></svg>`

