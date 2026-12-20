/** Short pieces shown as a reward for finishing a puzzle. */
export interface FactDiagram {
	size: 9 | 4;
	/** size*size characters, row by row: a digit, or "." for an empty cell. */
	digits: string;
	/** Cells highlighted in the first colour. */
	a?: number[];
	/** Cells highlighted in the second colour. */
	b?: number[];
	caption?: string;
}

export interface Fact {
	title: string;
	text: string;
	diagram?: FactDiagram;
}

export const FACTS: Fact[] = [
	{
		"title": "The architect nobody credited",
		"text": "The modern sudoku was devised by Howard Garns, a retired architect from Connersville, Indiana. It first appeared in May 1979 in Dell Pencil Puzzles and Word Games under the name Number Place, when Garns was 74. The magazine printed no byline. Years later the crossword editor Will Shortz noticed that Garns's name was in the list of contributors whenever the puzzle ran, and missing whenever it did not. Garns died in 1989, before the craze began."
	},
	{
		"title": "Six thousand billion billion grids",
		"text": "There are 6,670,903,752,021,072,936,960 different ways to fill in a sudoku grid correctly. Bertram Felgenhauer and Frazer Jarvis worked the figure out by computer in 2005. Shared out among the eight billion or so people alive today, that is more than 800 billion finished grids each. Nobody will ever run out of puzzles."
	},
	{
		"title": "Every cell sees twenty others",
		"text": "Each cell shares its row with eight others, its column with eight more, and its box with four that are in neither. That makes twenty cells whose digits it must avoid, and the number is the same for every cell on the grid, corner or centre. Every deduction in sudoku comes down to what those twenty cells allow.",
		"diagram": {
			"size": 9,
			"digits": ".................................................................................",
			"a": [
				24
			],
			"b": [
				6,
				7,
				8,
				15,
				16,
				17,
				18,
				19,
				20,
				21,
				22,
				23,
				25,
				26,
				33,
				42,
				51,
				60,
				69,
				78
			],
			"caption": "One cell and the twenty it must differ from"
		}
	},
	{
		"title": "What the name means",
		"text": "The Japanese publisher Nikoli introduced the puzzle to its readers in 1984 under the title \"Suuji wa dokushin ni kagiru\", which means roughly \"the digits must be single\", single in the sense of unmarried. That was too much of a mouthful, so it was shortened to sudoku: \"su\" for number and \"doku\" for single. Nikoli registered the name as a trademark in Japan, so rival Japanese publishers still call the puzzle Number Place."
	},
	{
		"title": "Five billion truly different grids",
		"text": "Many finished grids are the same grid in disguise: turned round, reflected, with rows shuffled or the digits renamed. Ed Russell and Frazer Jarvis counted the grids that remain once every such disguise is removed. The answer, published in 2005, is 5,472,730,538. That is still more than half a grid for every person on Earth."
	},
	{
		"title": "A map with nine colours",
		"text": "Mathematicians treat sudoku as a map-colouring problem. Picture 81 countries, one per cell, where two countries share a border whenever their cells lie in the same row, column or box. Solving the puzzle means colouring the map with nine colours so that no neighbours match. An ordinary flat map never needs more than four colours. This one needs all nine, because the nine cells in a row are all neighbours of each other."
	},
	{
		"title": "The judge and The Times",
		"text": "Sudoku reached Britain through Wayne Gould, a New Zealander who had retired as a judge in Hong Kong. He came across a book of the puzzles in a Tokyo bookshop in 1997 and spent about six years writing a computer program to produce them. He then persuaded The Times to try one. It appeared on 12 November 2004 under the name Su Doku. Gould supplied his puzzles to newspapers free of charge."
	},
	{
		"title": "Disguising a grid",
		"text": "A finished grid can be altered in several ways and remain a correct sudoku. Swap two digits everywhere they appear. Swap two rows that share the same boxes, or two columns likewise. Swap whole bands of three rows. Turn the grid a quarter turn, or flip it in a mirror. Each change gives a grid that looks new but is the old one in disguise.",
		"diagram": {
			"size": 4,
			"digits": "1234341221434321",
			"a": [
				0,
				6,
				9,
				15
			],
			"b": [
				1,
				7,
				8,
				14
			],
			"caption": "Swap every 1 with every 2 and each row, column and box still holds 1 to 4."
		}
	},
	{
		"title": "Two missing digits spoil it",
		"text": "A proper sudoku must show at least eight of the nine digits among its clues. Suppose neither 1 nor 2 appeared. Take any solution and swap every 1 with every 2: the rows, columns and boxes still work and no clue has been disturbed, so there is a second solution. The small grid here shows the same swap on a four by four puzzle.",
		"diagram": {
			"size": 4,
			"digits": "1234341221434321",
			"a": [
				0,
				6,
				9,
				15
			],
			"b": [
				1,
				7,
				8,
				14
			],
			"caption": "Swap the 1s and 2s and every row, column and box still works"
		}
	},
	{
		"title": "Euler did not invent it",
		"text": "The Swiss mathematician Leonhard Euler is sometimes credited with inventing sudoku. He did not. What he studied, in a paper published in 1782, were Latin squares: grids in which each symbol appears once in every row and every column. The name comes from the Latin letters he used as symbols. A finished sudoku is a Latin square that obeys one further rule, about the boxes, and that rule came two centuries later.",
		"diagram": {
			"size": 4,
			"digits": "1234234134124123",
			"a": [
				1,
				4
			],
			"caption": "A Latin square that is not a sudoku. Every row and column is correct, but the boxes are not: the top-left one holds two 2s."
		}
	},
	{
		"title": "Seventeen clues at least",
		"text": "No sudoku with a single solution has fewer than 17 clues. Gary McGuire, Bastian Tugemann and Gilles Civario settled the matter in a paper released on New Year's Day 2012. Their program hunted through every possible grid for a 16-clue puzzle and found none. The search took about 800 years of processor time on an Irish supercomputer."
	},
	{
		"title": "The naked pair",
		"text": "Suppose two cells in a row can each hold only a 3 or an 8. Nobody knows yet which goes where, but between them those two cells will use up the row's 3 and its 8. So both digits can be struck from the other seven cells in the row. The same reasoning works in a column or a box.",
		"diagram": {
			"size": 9,
			"digits": ".................................................................................",
			"a": [
				37,
				42
			],
			"b": [
				36,
				38,
				39,
				40,
				41,
				43,
				44
			],
			"caption": "The two cells of the pair, and the seven that lose both digits"
		}
	},
	{
		"title": "A French near miss",
		"text": "French newspapers came close to sudoku in the 1890s. In November 1892 Le Siècle printed a nine-by-nine number square with gaps to fill, though it used two-digit numbers and needed arithmetic. In July 1895 its rival La France ran a version using only the digits 1 to 9. The three-by-three boxes were not marked on the grid, yet each one did contain all nine digits. Such puzzles ran for about a decade and vanished around the First World War."
	},
	{
		"title": "Seventy-seven is not enough",
		"text": "A sudoku can have 77 of its 81 cells filled in and still have two answers. It happens when the four empty cells form a rectangle across two boxes and need the same pair of digits. The pair fits either way round. Solvers call this a deadly rectangle. Fill in any one of the four and the puzzle is settled.",
		"diagram": {
			"size": 9,
			"digits": "53467891267219534819834256785976.42.42685.79.713924856961537284287419635345286179",
			"a": [
				32,
				44
			],
			"b": [
				35,
				41
			],
			"caption": "Put 1 in one colour and 3 in the other, or the reverse. Both work."
		}
	},
	{
		"title": "The X-wing",
		"text": "Suppose that in two different rows, the 7 can only go in the same two columns. The four possible cells form the corners of a rectangle, and the two 7s must sit on one diagonal or the other. Either way, each of those columns gets its 7 from a corner, so 7 can be ruled out everywhere else in both columns.",
		"diagram": {
			"size": 9,
			"digits": ".................................................................................",
			"a": [
				11,
				16,
				56,
				61
			],
			"b": [
				2,
				7,
				20,
				25,
				29,
				34,
				38,
				43,
				47,
				52,
				65,
				70,
				74,
				79
			],
			"caption": "Four corners of the X-wing, and the cells in the two columns that are cleared"
		}
	},
	{
		"title": "Why the clues look tidy",
		"text": "Many newspaper sudokus have their starting numbers laid out in a pattern that looks the same when the page is turned upside down. The habit comes from Nikoli, the Japanese publisher, which decided in 1986 that the clues in its puzzles must form a symmetrical pattern. The rule is purely a matter of looks. By Nikoli's own account, the puzzle had been slow to catch on in Japan and became a big hit after the change.",
		"diagram": {
			"size": 9,
			"digits": "53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79",
			"a": [
				0,
				1,
				4
			],
			"b": [
				76,
				79,
				80
			],
			"caption": "Turn the grid upside down and the top row's clues land exactly where the bottom row's were."
		}
	},
	{
		"title": "The little four by four",
		"text": "The small 4x4 sudoku, sometimes called shidoku, uses the digits 1 to 4 in four boxes of four cells. It has exactly 288 finished grids, against the thousands of billions of billions for the full-sized game. Its smallest puzzles need four clues. Three clues are never enough to pin down a single answer.",
		"diagram": {
			"size": 4,
			"digits": "12......3.4.....",
			"a": [
				0,
				1,
				8,
				10
			],
			"caption": "Four clues, and only one way to finish."
		}
	},
	{
		"title": "The Phistomefel ring",
		"text": "In every finished sudoku, the sixteen cells that ring the centre box hold exactly the same collection of digits as the sixteen cells in the four corner blocks of two by two. Count the 4s in the ring and the corners will have the same number, and so on for each digit. A puzzle setter who goes by the name Phistomefel pointed this out in 2020.",
		"diagram": {
			"size": 9,
			"digits": ".................................................................................",
			"a": [
				20,
				21,
				22,
				23,
				24,
				29,
				33,
				38,
				42,
				47,
				51,
				56,
				57,
				58,
				59,
				60
			],
			"b": [
				0,
				1,
				7,
				8,
				9,
				10,
				16,
				17,
				63,
				64,
				70,
				71,
				72,
				73,
				79,
				80
			],
			"caption": "The ring and the four corners always hold the same sixteen digits"
		}
	},
	{
		"title": "The trial sudoku stopped",
		"text": "In June 2008 a drug trial at Sydney District Court was abandoned on its 66th day, at a cost of about a million Australian dollars, because several of the jurors had been doing sudoku during the evidence. They had appeared to be taking careful notes. What gave them away was that they were seen writing down the page instead of across it. The jury's forewoman admitted to it, and Judge Peter Zahra discharged the jury."
	},
	{
		"title": "What the boxes rule out",
		"text": "Drop the box rule and keep only the rows and columns, and a sudoku becomes what mathematicians call a Latin square. There are 5,524,751,496,156,892,842,531,225,600 Latin squares of size nine. Only about one in 830,000 of them also has the digits 1 to 9 in each of its nine boxes. Those few are the sudoku grids."
	},
	{
		"title": "Checking is easier than finding",
		"text": "Checking a finished sudoku is quick work: run an eye along each row, column and box. Finding the answer is another matter. In 2003 Takayuki Yato and Takahiro Seta proved that sudoku on ever larger grids, 16 by 16, 25 by 25 and beyond, is what mathematicians call NP-complete. Nobody knows a method for such problems that stays fast as the grid grows."
	},
	{
		"title": "The hardest sudoku, perhaps",
		"text": "In 2012 the Finnish mathematician Arto Inkala published a sudoku that he believed was the most difficult yet made. It took him about three months to construct and has 21 starting numbers, which is not especially few. The difficulty lies in how many steps of reasoning are needed before a single square can be filled. Inkala was careful with his claim: he said the hardest puzzle of all had probably not been found yet."
	},
	{
		"title": "Forty-five every time",
		"text": "The digits 1 to 9 add up to 45, so every row, every column and every box in a finished sudoku has the same total. The whole grid always comes to 405, whatever the puzzle. Sudoku needs no arithmetic at all, but the sums are a handy check: a row that does not make 45 has a mistake in it."
	},
	{
		"title": "How a computer does it",
		"text": "A computer solves sudoku by trial and retreat. It places a digit, carries on, and steps back as soon as something goes wrong. Donald Knuth described a method in 2000 that he called dancing links, in which each choice is unhooked from a chain of options in such a way that it can be hooked straight back in. With it, a newspaper puzzle is solved in far less time than a blink."
	},
	{
		"title": "Same game, different shapes",
		"text": "Sudoku is a set of overlapping groups of nine cells, each of which must hold every digit once. The standard puzzle has 27 groups: nine rows, nine columns and nine boxes. Jigsaw sudoku swaps the square boxes for irregular shapes of nine cells. Sudoku X keeps the boxes and adds the two long diagonals as extra groups. The solving logic carries over unchanged."
	}
];
